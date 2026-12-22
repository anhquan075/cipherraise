import assert from "node:assert/strict";
import { test } from "node:test";
import { firstContribution, standardWrap } from "../src/lib/standard-wrap.ts";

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
