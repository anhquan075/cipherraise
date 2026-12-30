import assert from "node:assert/strict";
import { test } from "node:test";
import { zeroAddress, zeroHash, type Address, type PublicClient } from "viem";
import { finishRequest, nextFinishStep, readFinish, type FinishRaise, type FinishState } from "../src/lib/auto-finish.ts";

const idle: FinishState = { state: 4, contributed: true, refunded: false, claimed: false, leftover: false, canTrade: false, dividend: false };
const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;

test("a launched raise is finished in order: claim, returned quote, trade, dividend", () => {
  const all = { ...idle, leftover: true, canTrade: true, dividend: true };
  assert.equal(nextFinishStep(all), "claim");
  assert.equal(nextFinishStep({ ...all, claimed: true }), "leftover");
  assert.equal(nextFinishStep({ ...all, claimed: true, leftover: false }), "trade");
  assert.equal(nextFinishStep({ ...all, claimed: true, leftover: false, canTrade: false }), "dividend");
  assert.equal(nextFinishStep({ ...idle, claimed: true }), null);
});

test("a failed raise is refunded once, and nothing is claimed before a raise settles", () => {
  assert.equal(nextFinishStep({ ...idle, state: 2 }), "refund");
  assert.equal(nextFinishStep({ ...idle, state: 2, refunded: true }), null);
  for (const state of [0, 1, 3, 5]) assert.equal(nextFinishStep({ ...idle, state }), null);
});

test("a wallet that never contributed is asked for nothing", () => {
  for (const state of [2, 4]) assert.equal(nextFinishStep({ ...idle, state, contributed: false, dividend: true, canTrade: true }), null);
});

const raise: FinishRaise = { address: addr(1), state: 4, taxVault: addr(2), priced: true, launcherKind: "flap", trader: addr(3) };
const chain = (answers: Record<string, unknown>) => ({
  readContract: async ({ functionName }: { functionName: string }) => {
    if (!(functionName in answers)) throw new Error(`unexpected read: ${functionName}`);
    return answers[functionName];
  },
}) as unknown as PublicClient;

test("the chain says what is left, on a guest raise with hidden limits", async () => {
  const before = { hasContributed: true, claimed: true, traded: false, accRevenuePerUnit: 0n, claimedTax: zeroHash };
  assert.equal(nextFinishStep(await readFinish(chain(before), raise, addr(9))), "trade");
  // The tax still sits in Flap's processor after the trade. The dividend claim moves it by itself.
  assert.equal(nextFinishStep(await readFinish(chain({ ...before, traded: true }), raise, addr(9))), "dividend");
  assert.equal(nextFinishStep(await readFinish(chain({ ...before, traded: true, accRevenuePerUnit: 5n, claimedTax: `0x${"1".repeat(64)}` }), raise, addr(9))), null);
});

test("other raises are read without the guest contract, the vault or the price reads they do not have", async () => {
  const plain = { ...raise, priced: false, trader: undefined };
  assert.equal(nextFinishStep(await readFinish(chain({ contributions: `0x${"1".repeat(64)}`, claimed: false, accRevenuePerUnit: 0n, claimedTax: zeroHash }), plain, addr(9))), "claim");
  assert.equal(nextFinishStep(await readFinish(chain({ contributions: `0x${"1".repeat(64)}`, claimed: true, accRevenuePerUnit: 0n, claimedTax: zeroHash }), plain, addr(9))), null);
  assert.equal(nextFinishStep(await readFinish(chain({ contributions: `0x${"1".repeat(64)}`, refunded: false }), { ...plain, state: 2 }, addr(9))), "refund");
  const fork = { ...plain, launcherKind: "openfour" as const, taxVault: zeroAddress };
  assert.equal(nextFinishStep(await readFinish(chain({ contributions: `0x${"1".repeat(64)}`, claimed: true, leftoverUnits: 7n, leftoverClaimed: false }), fork, addr(9))), "leftover");
});

test("each step goes to the contract that owns it", () => {
  assert.equal(finishRequest("claim", raise, addr(9)).request.address, raise.address);
  assert.equal(finishRequest("trade", raise, addr(9)).request.address, raise.trader);
  assert.equal(finishRequest("dividend", raise, addr(9)).request.address, raise.taxVault);
  assert.deepEqual(finishRequest("leftover", raise, addr(9)).request.args, [addr(9)]);
});
