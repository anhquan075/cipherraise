import assert from "node:assert/strict";
import { test } from "node:test";
import { abortStep, readAbortTarget } from "./abort-target.ts";
import { RaiseState } from "../supabase/functions/_shared/keeper-decision.ts";

const raise = "0x00000000000000000000000000000000000000aa";
const olderQuote = "0x00000000000000000000000000000000000000bb";

const reader = (values: Record<string, unknown>) => async (address: string, functionName: string) => {
  assert.equal(address, raise, "every value comes from the raise, not from the current deployment record");
  if (!(functionName in values)) assert.fail(`unexpected read of ${functionName}`);
  return values[functionName];
};

test("the refund token and the opening time come from the raise itself", async () => {
  const target = await readAbortTarget(
    reader({ cQuote: olderQuote, state: RaiseState.Closing, closedAt: 1_000n, CLOSE_TIMEOUT: 604_800n }),
    raise,
    "abortStalledClose",
  );
  assert.deepEqual(target, { quote: olderQuote, state: RaiseState.Closing, opens: 605_800n });
});

test("abortLaunch counts from the reveal, not from the close", async () => {
  const target = await readAbortTarget(
    reader({ cQuote: olderQuote, state: RaiseState.Unwrapping, finalizedAt: 2_000n, ABORT_LAUNCH_DELAY: 86_400n }),
    raise,
    "abortLaunch",
  );
  assert.deepEqual(target, { quote: olderQuote, state: RaiseState.Unwrapping, opens: 88_400n });
});

test("a raise that never reached the step has no opening time", async () => {
  const read = reader({ cQuote: olderQuote, state: RaiseState.Closing, closedAt: 0n, CLOSE_TIMEOUT: 604_800n });
  await assert.rejects(readAbortTarget(read, raise, "abortStalledClose"), /has not closed/);
});

test("waits until the timeout, then aborts exactly at the boundary", () => {
  const t = { state: RaiseState.Closing, opens: 100n };
  assert.equal(abortStep("abortStalledClose", t, 99n, false), "wait");
  assert.equal(abortStep("abortStalledClose", t, 100n, false), "abort");
});

test("an interrupted run goes on with the refund and never repeats a finished one", () => {
  const t = { state: RaiseState.Refunding, opens: 100n };
  assert.equal(abortStep("abortStalledClose", t, 200n, false), "refund");
  assert.throws(() => abortStep("abortStalledClose", t, 200n, true), /already refunded/);
});

test("refuses a raise in the wrong state", () => {
  assert.throws(() => abortStep("abortStalledClose", { state: RaiseState.Unwrapping, opens: 1n }, 2n, false), /expected Closing/);
  assert.throws(() => abortStep("abortLaunch", { state: RaiseState.Closing, opens: 1n }, 2n, false), /expected Unwrapping/);
});
