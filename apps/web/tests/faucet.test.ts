import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, CLAIMED_COOKIE, FAUCET_ADDRESS, hasClaimed, type FaucetChain } from "../api/faucet.ts";
import record from "../src/data/gas-faucet.json" with { type: "json" };

const judge = "0x1111111111111111111111111111111111111111";
const hash = `0x${"a".repeat(64)}` as const;
const chain = (over: Partial<FaucetChain> = {}): FaucetChain => ({ ready: async () => true, drip: async () => hash, ...over });
const reverts = (errorName: string) => async () => { throw Object.assign(new Error("reverted"), { cause: { data: { errorName } } }); };

test("the site learns whether the faucet can pay before it offers the button", async () => {
  assert.deepEqual(await answer("GET", undefined, chain()), [200, { open: true, used: false }]);
  assert.deepEqual(await answer("GET", undefined, chain({ ready: async () => false })), [200, { open: false, used: false }]);
  assert.deepEqual(await answer("GET", undefined, null), [200, { open: false, used: false }]);
  assert.deepEqual(await answer("GET", undefined, chain({ ready: async () => { throw new Error("rpc"); } })), [200, { open: false, used: false }]);
});

test("the button pays from the recorded faucet", () => {
  assert.equal(FAUCET_ADDRESS, record.address);
});

test("a wallet gets its test BNB", async () => {
  const sent: string[] = [];
  assert.deepEqual(await answer("POST", { address: judge }, chain({ drip: async (to) => { sent.push(to); return hash; } })), [200, { hash }]);
  assert.deepEqual(sent, [judge]);
});

test("one visitor claims once, whichever wallet they switch to", async () => {
  const drip = async () => assert.fail("must not send");
  assert.deepEqual(await answer("GET", undefined, chain(), true), [200, { open: true, used: true }]);
  assert.deepEqual(await answer("POST", { address: judge }, chain({ drip }), true), [409, { error: "visitor" }]);
  assert.equal(hasClaimed(undefined), false);
  assert.equal(hasClaimed("theme=dark; not_cr_gas=1"), false);
  assert.equal(hasClaimed(`theme=dark; ${CLAIMED_COOKIE.split(";")[0]}`), true);
  assert.match(CLAIMED_COOKIE, /HttpOnly.*Secure.*SameSite=Strict/);
});

test("only a real address reaches the chain", async () => {
  const drip = async () => assert.fail("must not send");
  for (const body of [undefined, null, "x", {}, { address: 5 }, { address: "0x12" }, { address: `0x${"0".repeat(40)}` }]) {
    assert.deepEqual(await answer("POST", body, chain({ drip })), [400, { error: "address" }]);
  }
  assert.deepEqual(await answer("DELETE", { address: judge }, chain({ drip })), [405, { error: "method" }]);
  assert.deepEqual(await answer("POST", { address: judge }, null), [503, { error: "off" }]);
});

test("each refusal by the contract keeps its own reason, and nothing else leaks out", async () => {
  for (const [name, error] of [["AlreadyClaimed", "claimed"], ["HasEnough", "enough"], ["DailyLimit", "limit"], ["SendFailed", "empty"]] as const) {
    assert.deepEqual(await answer("POST", { address: judge }, chain({ drip: reverts(name) })), [409, { error }]);
  }
  assert.deepEqual(await answer("POST", { address: judge }, chain({ drip: async () => { throw new Error("nonce too low, key 0xsecret"); } })), [503, { error: "busy" }]);
});
