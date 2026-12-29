import assert from "node:assert/strict";
import { test } from "node:test";
import { LAUNCH_GAS_LIMIT, MIN_GAS_PRICE_WEI, RaiseState } from "../supabase/functions/_shared/keeper-decision.ts";
import { stepLauncher } from "../supabase/functions/_shared/keeper-step.ts";

const launcher = "0x0000000000000000000000000000000000000001";
const handle = `0x${"01".repeat(32)}`;
const demandHandle = `0x${"02".repeat(32)}`;
const finalizedAt = 10_000n;
const launchWindow = finalizedAt + 86_400n;
const closeWindow = 1_000n + 604_800n;

function fixture(now: bigint, state: number = RaiseState.Unwrapping, overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    state, saleDeadline: 900n, closedAt: 1_000n, CLOSE_TIMEOUT: 604_800n,
    finalizedAt, ABORT_LAUNCH_DELAY: 86_400n, quoteAdapter: "adapter", cQuote: "cquote", unwrapRequestId: handle,
    LEVELS: Object.assign(new Error("no such function"), { name: "ContractFunctionRevertedError" }),
    underlyingToken: "token", revealedTotal: 2n, hardCap: 5n, rate: 100n, balanceOf: 200n, totalRaised: handle,
  };
  Object.assign(values, overrides);
  const calls: string[] = [];
  const sent: { functionName: string; args?: unknown[]; gas: bigint }[] = [];
  const opened: string[][] = [];
  const failures = { simulation: undefined as Error | undefined, revert: "" };
  const ctx = {
    immutables: new Map(),
    publicClient: {
      getBlock: async () => ({ timestamp: now }),
      readContract: async ({ functionName }: { functionName: string }) => {
        assert.ok(Object.hasOwn(values, functionName), functionName);
        if (values[functionName] instanceof Error) throw values[functionName];
        return values[functionName];
      },
      getGasPrice: async () => 0n,
      simulateContract: async (request: { address: string; functionName: string; gas: bigint }) => {
        assert.equal(request.address, launcher);
        assert.equal(request.gas, LAUNCH_GAS_LIMIT);
        calls.push(`simulate ${request.functionName}`);
        if (failures.simulation) throw failures.simulation;
      },
      waitForTransactionReceipt: async ({ hash }: { hash: string }) => {
        calls.push(`receipt ${hash}`);
        return { status: failures.revert === hash ? "reverted" : "success" };
      },
    },
    walletClient: {
      writeContract: async (request: { address: string; functionName: string; args?: unknown[]; gasPrice: bigint; gas: bigint }) => {
        assert.equal(request.address, launcher);
        assert.equal(request.gasPrice, MIN_GAS_PRICE_WEI);
        if (request.functionName === "launch") assert.equal(request.gas, LAUNCH_GAS_LIMIT);
        calls.push(request.functionName);
        sent.push(request);
        return request.functionName;
      },
    },
    sdk: { decryption: { decryptPublicValues: async (handles: string[]) => {
      opened.push(handles);
      return { clearValues: { [handle]: 2n, [demandHandle]: 7n }, decryptionProof: "0xab" };
    } } },
  };
  return { calls, sent, opened, failures, run: () => stepLauncher(ctx as unknown as Parameters<typeof stepLauncher>[0], launcher) };
}

test("launch still takes priority after the abort window opens", async () => {
  const { run, calls } = fixture(launchWindow);
  assert.deepEqual(await run(), { kind: "progressed" });
  assert.deepEqual(calls, ["simulate launch", "launch", "receipt launch"]);
});

test("a mined launch revert falls back to abort only once the window opens", async () => {
  for (const now of [launchWindow - 1n, launchWindow]) {
    const { run, calls, failures } = fixture(now);
    failures.revert = "launch";
    const expected = ["simulate launch", "launch", "receipt launch"];
    if (now < launchWindow) await assert.rejects(run, /reverted on chain/);
    else {
      assert.deepEqual(await run(), { kind: "progressed" });
      expected.push("abortLaunch", "receipt abortLaunch");
    }
    assert.deepEqual(calls, expected);
  }
});

test("a simulation timeout never becomes an abort", async () => {
  const { run, calls, failures } = fixture(launchWindow);
  failures.simulation = Object.assign(new Error("node unavailable"), { name: "TimeoutError" });
  await assert.rejects(run, /node unavailable/);
  assert.deepEqual(calls, ["simulate launch"]);
});

test("a rejected simulation skips launch and a failed abort is not progress", async () => {
  const { run, calls, failures } = fixture(launchWindow);
  failures.simulation = Object.assign(new Error("revert"), { name: "ContractFunctionRevertedError" });
  failures.revert = "abortLaunch";
  await assert.rejects(run, /aborted launch reverted on chain/);
  assert.deepEqual(calls, ["simulate launch", "abortLaunch", "receipt abortLaunch"]);
});

test("a stalled close uses the close timeout and the correct abort call", async () => {
  const { run, calls, failures } = fixture(closeWindow, RaiseState.Closing);
  failures.revert = "finalize";
  assert.deepEqual(await run(), { kind: "progressed" });
  assert.deepEqual(calls, ["finalize", "receipt finalize", "abortStalledClose", "receipt abortStalledClose"]);
});

test("an oversubscribed raise launches with the hard cap, not the whole total", async () => {
  // Total 9, cap 2: only 2 units (200 wei here) are ever unwrapped, and that is enough.
  const { run, calls } = fixture(finalizedAt + 1n, RaiseState.Unwrapping, { revealedTotal: 9n, hardCap: 2n });
  assert.deepEqual(await run(), { kind: "progressed" });
  assert.deepEqual(calls, ["simulate launch", "launch", "receipt launch"]);
});

/** A price-limit raise answers `LEVELS` and has no `totalRaised`, so reading that fails the test. */
const priced = { LEVELS: 8, openedLevel: handle, openedDemand: demandHandle, poolUnits: 2n, totalRaised: undefined };

test("a price-limit raise opens its level and demand with one proof", async () => {
  const { run, sent, opened } = fixture(2_000n, RaiseState.Closing, priced);
  assert.deepEqual(await run(), { kind: "progressed" });
  assert.deepEqual(opened, [[handle, demandHandle]]);
  assert.deepEqual(sent.map((r) => [r.functionName, r.args]), [["finalize", [2, 7n, "0xab"]]]);
});

test("an ordinary raise still opens only its total", async () => {
  const { run, sent, opened } = fixture(2_000n, RaiseState.Closing);
  await run();
  assert.deepEqual(opened, [[handle]]);
  assert.deepEqual(sent.map((r) => [r.functionName, r.args]), [["finalize", [2n, "0xab"]]]);
});

test("a price-limit raise launches once its own pool amount has arrived, below the hard cap and the demand", async () => {
  // 200 wei covers the pool of 2 units. The demand is 9 and the hard cap 5, and neither is what gets unwrapped.
  const { run, calls } = fixture(finalizedAt + 1n, RaiseState.Unwrapping, { ...priced, revealedTotal: 9n });
  await run();
  assert.deepEqual(calls, ["simulate launch", "launch", "receipt launch"]);
});

test("the close leaves enough gas to find a price among eight levels", async () => {
  const { run, sent } = fixture(1_000n, RaiseState.Open);
  await run();
  assert.equal(sent[0]!.functionName, "close");
  assert.ok(sent[0]!.gas >= 1_800_000n);
});

test("a network failure while asking which kind of raise it is never aborts the raise", async () => {
  const LEVELS = Object.assign(new Error("node unavailable"), { name: "HttpRequestError" });
  for (const [now, state] of [[closeWindow, RaiseState.Closing], [launchWindow, RaiseState.Unwrapping]] as const) {
    const { run, calls } = fixture(now, state, { LEVELS });
    await assert.rejects(run, /node unavailable/);
    assert.deepEqual(calls, []);
  }
});
