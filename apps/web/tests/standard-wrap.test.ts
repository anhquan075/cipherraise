import assert from "node:assert/strict";
import { test } from "node:test";
import { crowdContribution, firstContribution, standardWrap } from "../src/lib/standard-wrap.ts";

test("every wallet in a raise is offered the same wrap, and any allowed deposit fits inside it", () => {
  assert.equal(standardWrap({ walletCap: 1_500_000_000n, hardCap: 3_000_000_000n }), "1500");
  assert.equal(standardWrap({ walletCap: 1_000n, hardCap: 3_000n }), "0.001");
  assert.equal(standardWrap({ walletCap: 5_000_000n, hardCap: 3_000_000n }), "3");
});

test("the suggestion can be typed back into the amount field without commas", () => {
  assert.equal(standardWrap({ walletCap: 1_234_567_890_123n, hardCap: 2_000_000_000_000n }), "1234567.890123");
});

test("the first contribution stays below the wrap, so the two public and private amounts do not start equal", () => {
  assert.equal(firstContribution("50", "1500"), "50");
  assert.equal(firstContribution("0.004", "0.001"), "0.0005");
  assert.equal(firstContribution("0.004", "0.004"), "0.002");
  assert.equal(firstContribution("1", "0.000001"), "0.000001");
});

test("a raise with a minimum crowd starts each wallet on its own amount, large enough to count and to fill the raise", () => {
  const raise = { minRaise: 2_000_000_000n, minContributors: 3, walletCap: 2_000_000_000n };
  const low = Number(crowdContribution(raise, () => 0));
  const high = Number(crowdContribution(raise, () => 0.999999));
  assert.ok(low * 3 >= 2_000 && low >= 2_000 / 12);
  assert.ok(high > low && high < 2_000);
  assert.notEqual(crowdContribution(raise, () => 0.2), crowdContribution(raise, () => 0.3));
});

test("a wallet limit too low for a random range falls back to half of the limit", () => {
  assert.equal(crowdContribution({ minRaise: 2_000n, minContributors: 3, walletCap: 700n }, () => 0.5), "0.00035");
});

test("a small WBNB raise with a minimum crowd still starts each visitor at a different amount that counts", () => {
  const raise = { minRaise: 2_000n, minContributors: 3, walletCap: 4_000n };
  assert.equal(crowdContribution(raise, () => 0), "0.000667");
  assert.equal(crowdContribution(raise, () => 0.999999), "0.0036");
});
