import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertReceiptSucceeded,
  decideAction,
  LAUNCH_GAS_LIMIT,
  RaiseState,
  type LauncherSnapshot,
} from "./keeper-decision.ts";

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
