import assert from "node:assert/strict";
import { test } from "node:test";
import { walletAmount } from "../src/lib/wallet-amount.ts";

test("wallet actions use the same decimal value for both mobile keyboards", () => {
  for (const text of ["0.02", "0,02", ",02"]) assert.equal(walletAmount(text), "0.02");
  assert.equal(walletAmount("0,005"), "0.005");
  assert.equal(walletAmount("1,1250"), "1.1250");
  assert.equal(walletAmount("2,000.50"), "2000.50");
  assert.equal(walletAmount("1,000,000"), "1000000");
  assert.equal(walletAmount("2.000"), "2.000");
});

test("wallet actions reject ambiguous grouping, malformed input and excess precision", () => {
  for (const text of ["2,000", "12,345", "2,0.00", "1,,2", "0,1234567", "-1", ""]) {
    assert.equal(walletAmount(text), null);
  }
});
