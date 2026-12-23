import assert from "node:assert/strict";
import { test } from "node:test";
import { abortBudget, prepareAbort } from "./evidence-abort.ts";
import { RaiseState, RevertedError } from "../supabase/functions/_shared/keeper-decision.ts";

test("a disabled factory uses the full floor; enabled factories apply the discount", () => {
  assert.deepEqual(abortBudget(false, 0, 5), { low: 375, high: 750 });
  assert.deepEqual(abortBudget(true, 5000, 5), { low: 187, high: 375 });
});

test("a missing or too low floor stops setup before funding", () => {
  for (const bps of [0, 1, 100]) assert.throws(() => abortBudget(true, bps, 5), /floor too low/);
  assert.throws(() => abortBudget(true, 10_001, 5), /invalid Portal multiplier/);
});

const timing = { finalizedAt: 100n, delay: 86_400n, now: 86_500n };
const revert = async () => { throw new RevertedError("launch reverted"); };

test("waits until the contract delay passes and permits abort exactly at the boundary", async () => {
  const before = await prepareAbort(RaiseState.Unwrapping, undefined, { ...timing, now: 86_499n }, revert);
  assert.deepEqual(before, { action: "wait", opens: 86_500n });
  const at = await prepareAbort(RaiseState.Unwrapping, undefined, timing, revert);
  assert.deepEqual(at, { action: "abort", opens: 86_500n });
});

test("only an EVM revert qualifies, not a successful launch or an RPC outage", async () => {
  const check = (simulate: () => Promise<unknown>) => prepareAbort(RaiseState.Unwrapping, undefined, timing, simulate);
  await assert.rejects(check(async () => undefined), /simulation succeeded/);
  await assert.rejects(check(async () => { throw new Error("offline"); }), /offline/);
});

test("resumes a mined abort without simulating an already refunded raise or accepting unrelated refunds", async () => {
  const resume = (status?: "sent" | "ok" | "failed") =>
    prepareAbort(RaiseState.Refunding, status, timing, async () => assert.fail("unexpected simulation"));
  assert.deepEqual(await resume("sent"), { action: "resume" });
  assert.deepEqual(await resume("ok"), { action: "resume" });
  await assert.rejects(resume(), /without a recorded abort/);
  await assert.rejects(resume("failed"), /without a recorded abort/);
  await assert.rejects(prepareAbort(RaiseState.Launched, undefined, timing, revert), /unlaunched/);
});
