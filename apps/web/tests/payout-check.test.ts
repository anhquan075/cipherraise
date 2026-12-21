import assert from "node:assert/strict";
import { test } from "node:test";
import { dividendRecord, payoutMatches } from "../src/lib/payout-check.ts";

test("a local dividend record exports only public receipt context, verdict and rounding policy", () => {
  for (const direct of [true, false]) {
    const result = dividendRecord("0xabc", direct, !direct);
    assert.deepEqual(Object.keys(result), ["chainId", "receipt", "claim", "localCheck", "rule"]);
    assert.equal(result.claim, direct ? "direct" : "relayed");
    assert.equal(result.localCheck, direct ? "fail" : "pass");
    assert.match(result.rule, /floor/);
  }
});

test("returned quote checks use the unused units and require a positive rounded payout", () => {
  const terms = { kind: "leftover", total: 1875n, unused: 20n } as const;
  assert.ok(payoutMatches(500n, 100n, 105n, terms));
  assert.ok(!payoutMatches(500n, 100n, 106n, terms));
  assert.ok(!payoutMatches(1n, 100n, 100n, terms));
  assert.ok(!payoutMatches(500n, 100n, 105n, { ...terms, total: 0n }));
});

test("a dividend must match both the cumulative credit and the actual incremental balance", () => {
  const terms = { kind: "dividend", accumulator: 333_333_333n, paidBefore: 2n, paidAfter: 3n } as const;
  assert.ok(payoutMatches(10n, 90n, 91n, terms));
  assert.ok(!payoutMatches(10n, 90n, 93n, terms));
  assert.ok(!payoutMatches(10n, 90n, 91n, { ...terms, paidAfter: 4n }));
  assert.ok(!payoutMatches(10n, 90n, 90n, { ...terms, paidBefore: 3n }));
});

test("share verification uses post-vesting reserve and integer division, including large values", () => {
  const terms = { kind: "share", reserved: 10n ** 18n, total: 3n } as const;
  assert.ok(payoutMatches(2n, 1n, 666_666_666_666_666_667n, terms));
  assert.ok(!payoutMatches(2n, 1n, 666_666_666_666_666_668n, terms));
  assert.ok(!payoutMatches(2n, 1n, 2n, { ...terms, total: 0n }));
});

test("a refund must clear the credit and restore the whole positive amount", () => {
  const terms = { kind: "refund", remaining: 0n } as const;
  assert.ok(payoutMatches(45n, 55n, 100n, terms));
  assert.ok(!payoutMatches(45n, 55n, 99n, terms));
  assert.ok(!payoutMatches(45n, 55n, 100n, { ...terms, remaining: 1n }));
  assert.ok(!payoutMatches(0n, 55n, 55n, terms));
});
