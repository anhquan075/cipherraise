import assert from "node:assert/strict";
import { test } from "node:test";
import { walletLimitWarning } from "../src/lib/raise-form-validation.ts";

test("the preset (a limit of half the maximum) draws no warning", () => {
  assert.equal(walletLimitWarning({ hardCap: "3000", walletCap: "1500" }), null);
  assert.equal(walletLimitWarning({ hardCap: "3000", walletCap: "1000" }), null);
});

test("a limit above half the maximum draws a warning, and one equal to the maximum a stronger one", () => {
  assert.match(walletLimitWarning({ hardCap: "3000", walletCap: "1501" }) ?? "", /more than half/);
  assert.match(walletLimitWarning({ hardCap: "3000", walletCap: "3000" }) ?? "", /equals the maximum raise/);
});

test("no warning while the numbers are not valid amounts, or the limit is above the maximum (an error elsewhere)", () => {
  assert.equal(walletLimitWarning({ hardCap: "", walletCap: "1500" }), null);
  assert.equal(walletLimitWarning({ hardCap: "3000", walletCap: "abc" }), null);
  assert.equal(walletLimitWarning({ hardCap: "3000", walletCap: "4000" }), null);
});
