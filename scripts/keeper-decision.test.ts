import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertReceiptSucceeded,
  attemptOrAbort,
  isRevert,
  isTransportError,
  RevertedError,
  runFinalizeStep,
  runLaunchStep,
  gasPriceWithFloor,
  MIN_GAS_PRICE_WEI,
  decideAction,
  LAUNCH_GAS_LIMIT,
  RaiseState,
  type LauncherSnapshot,
} from "../supabase/functions/_shared/keeper-decision.ts";

const base: LauncherSnapshot = {
  state: RaiseState.Open,
  now: 1_000n,
  saleDeadline: 2_000n,
  closedAt: 0n,
  closeTimeout: 7n * 24n * 3600n,
  finalizedAt: 0n,
  abortLaunchDelay: 24n * 3600n,
  unwrapArrived: false,
};

test("open sale waits until the deadline, then closes", () => {
  assert.deepEqual(decideAction(base), { kind: "wait", reason: "sale still open", seconds: 1_000n });
  assert.deepEqual(decideAction({ ...base, now: 2_000n }), { kind: "close" });
  assert.deepEqual(decideAction({ ...base, now: 9_999n }), { kind: "close" });
});

test("closing finalizes, and only falls back to abort after the 7 day timeout", () => {
  const closing = { ...base, state: RaiseState.Closing, closedAt: 5_000n };
  assert.deepEqual(decideAction({ ...closing, now: 5_000n + closing.closeTimeout - 1n }), {
    kind: "finalize",
    abortIfFails: false,
  });
  assert.deepEqual(decideAction({ ...closing, now: 5_000n + closing.closeTimeout }), {
    kind: "finalize",
    abortIfFails: true,
  });
});

test("checkingCrowd confirms crowd count, falling back to abort only after the 7 day timeout", () => {
  const checking = { ...base, state: RaiseState.CheckingCrowd, closedAt: 5_000n };
  assert.deepEqual(decideAction({ ...checking, now: 5_000n + checking.closeTimeout - 1n }), {
    kind: "confirmCrowd",
    abortIfFails: false,
  });
  assert.deepEqual(decideAction({ ...checking, now: 5_000n + checking.closeTimeout }), {
    kind: "confirmCrowd",
    abortIfFails: true,
  });
});

test("unwrapping finishes the unwrap first, then launches", () => {
  const unwrapping = { ...base, state: RaiseState.Unwrapping, finalizedAt: 10_000n, now: 10_100n };
  assert.deepEqual(decideAction(unwrapping), { kind: "finalizeUnwrap" });
  assert.deepEqual(decideAction({ ...unwrapping, unwrapArrived: true }), { kind: "launch", abortIfFails: false });
});

test("a launch that keeps failing is aborted only after the 24 h delay", () => {
  const unwrapping = { ...base, state: RaiseState.Unwrapping, finalizedAt: 10_000n, unwrapArrived: true };
  assert.deepEqual(decideAction({ ...unwrapping, now: 10_000n + unwrapping.abortLaunchDelay - 1n }), {
    kind: "launch",
    abortIfFails: false,
  });
  assert.deepEqual(decideAction({ ...unwrapping, now: 10_000n + unwrapping.abortLaunchDelay }), {
    kind: "launch",
    abortIfFails: true,
  });
});

test("a launched raise keeps syncing tax revenue; a refunding raise is finished", () => {
  assert.deepEqual(decideAction({ ...base, state: RaiseState.Launched }), { kind: "syncVault" });
  assert.equal(decideAction({ ...base, state: RaiseState.Refunding }).kind, "done");
  assert.equal(decideAction({ ...base, state: 99 }).kind, "done");
});

test("a reverted receipt is an error so the abort branches can run", () => {
  assert.throws(
    () => assertReceiptSucceeded({ status: "reverted" }, "launched token", "0xabc"),
    /launched token.*reverted.*0xabc/s,
  );
});

test("a successful receipt passes without throwing", () => {
  assert.doesNotThrow(() => assertReceiptSucceeded({ status: "success" }, "launched token", "0xabc"));
});

test("the launch gas limit covers the measured launch with a creator tranche, with headroom", () => {
  // A fork run against the real Portal measured 8,752,673 gas with a tranche; a smaller limit makes launch() run out of gas.
  assert.ok(LAUNCH_GAS_LIMIT >= (8_752_673n * 13n) / 10n);
});

/** Shaped like viem's errors: a wrapper whose `cause` chain ends in the interesting error. */
function viemLike(name: string, cause?: Error): Error {
  const e = new Error(name, cause ? { cause } : undefined);
  e.name = name;
  return e;
}
const contractRevert = () =>
  viemLike("ContractFunctionExecutionError", viemLike("ContractFunctionRevertedError"));
const transportFailure = () => viemLike("ContractFunctionExecutionError", viemLike("HttpRequestError"));

test("isRevert sees a reverted receipt and a contract revert, but not a network failure", () => {
  assert.equal(isRevert(new RevertedError("launch reverted on chain")), true);
  assert.equal(isRevert(contractRevert()), true);
  assert.equal(isRevert(transportFailure()), false);
  assert.equal(isRevert(new Error("fetch failed")), false);
  assert.equal(isRevert("not an error"), false);
});

test("isTransportError sees RPC and timeout failures, also when wrapped", () => {
  assert.equal(isTransportError(transportFailure()), true);
  assert.equal(isTransportError(viemLike("TimeoutError")), true);
  assert.equal(isTransportError(viemLike("WaitForTransactionReceiptTimeoutError")), true);
  assert.equal(isTransportError(contractRevert()), false);
  assert.equal(isTransportError(new Error("relayer said no")), false);
});

test("a failed attempt before the abort window is rethrown and never aborts", async () => {
  let aborted = false;
  await assert.rejects(
    attemptOrAbort(
      async () => {
        throw new RevertedError("launch reverted on chain");
      },
      async () => {
        aborted = true;
      },
      false,
      () => true,
    ),
    /launch reverted/,
  );
  assert.equal(aborted, false);
});

test("a failure the predicate accepts, after the abort window, falls through to the abort call", async () => {
  const calls: string[] = [];
  await attemptOrAbort(
    async () => {
      calls.push("attempt");
      throw new RevertedError("launch reverted on chain");
    },
    async () => {
      calls.push("abort");
    },
    true,
    isRevert,
    (err) => calls.push(`onAbort:${(err as Error).message}`),
  );
  assert.deepEqual(calls, ["attempt", "onAbort:launch reverted on chain", "abort"]);
});

test("a failure the predicate rejects is rethrown even after the abort window", async () => {
  let aborted = false;
  await assert.rejects(
    attemptOrAbort(
      async () => {
        throw transportFailure();
      },
      async () => {
        aborted = true;
      },
      true,
      isRevert,
    ),
    /ContractFunctionExecutionError/,
  );
  assert.equal(aborted, false);
});

test("a successful attempt never aborts, even inside the abort window", async () => {
  let aborted = false;
  await attemptOrAbort(
    async () => {},
    async () => {
      aborted = true;
    },
    true,
    () => true,
  );
  assert.equal(aborted, false);
});

test("if the abort call itself fails, that error surfaces", async () => {
  await assert.rejects(
    attemptOrAbort(
      async () => {
        throw new RevertedError("launch reverted");
      },
      async () => {
        throw new Error("abort reverted");
      },
      true,
      () => true,
    ),
    /abort reverted/,
  );
});

function recorder() {
  const calls: string[] = [];
  const ok = (name: string) => async () => void calls.push(name);
  const fail = (name: string, err: Error) => async () => {
    calls.push(name);
    throw err;
  };
  return { calls, ok, fail };
}

test("launch step: a revert inside the window calls abortLaunch and nothing else", async () => {
  const r = recorder();
  await runLaunchStep(
    { launch: r.fail("launch", contractRevert()), abortLaunch: r.ok("abortLaunch") },
    true,
  );
  assert.deepEqual(r.calls, ["launch", "abortLaunch"]);
});

test("launch step: a network failure inside the window does not abort", async () => {
  const r = recorder();
  await assert.rejects(
    runLaunchStep({ launch: r.fail("launch", transportFailure()), abortLaunch: r.ok("abortLaunch") }, true),
  );
  assert.deepEqual(r.calls, ["launch"]);
});

test("launch step: a revert before the window does not abort", async () => {
  const r = recorder();
  await assert.rejects(
    runLaunchStep({ launch: r.fail("launch", contractRevert()), abortLaunch: r.ok("abortLaunch") }, false),
  );
  assert.deepEqual(r.calls, ["launch"]);
});

test("launch step: success sends no abort", async () => {
  const r = recorder();
  await runLaunchStep({ launch: r.ok("launch"), abortLaunch: r.ok("abortLaunch") }, true);
  assert.deepEqual(r.calls, ["launch"]);
});

test("finalize step: a failure inside the window, including a relayer failure, calls abortStalledClose", async () => {
  const r = recorder();
  await runFinalizeStep(
    { finalize: r.fail("finalize", new Error("Relayer decryption failed for totalRaised")), abortStalledClose: r.ok("abortStalledClose") },
    true,
  );
  assert.deepEqual(r.calls, ["finalize", "abortStalledClose"]);
});

test("finalize step: an RPC failure inside the window does not abort", async () => {
  const r = recorder();
  await assert.rejects(
    runFinalizeStep({ finalize: r.fail("finalize", transportFailure()), abortStalledClose: r.ok("abortStalledClose") }, true),
  );
  assert.deepEqual(r.calls, ["finalize"]);
});

test("finalize step: a failure before the window does not abort", async () => {
  const r = recorder();
  await assert.rejects(
    runFinalizeStep({ finalize: r.fail("finalize", new Error("relayer down")), abortStalledClose: r.ok("abortStalledClose") }, false),
  );
  assert.deepEqual(r.calls, ["finalize"]);
});

test("the gas price never falls below the floor, even when the RPC estimates zero", () => {
  assert.equal(gasPriceWithFloor(0n), MIN_GAS_PRICE_WEI);
  assert.equal(gasPriceWithFloor(MIN_GAS_PRICE_WEI - 1n), MIN_GAS_PRICE_WEI);
  assert.equal(gasPriceWithFloor(5_000_000_000n), 5_000_000_000n);
});
