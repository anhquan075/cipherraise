import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryWindow, refundReason, splitTotal } from "../src/lib/recovery.ts";

test("use the chain clock and configured delay, including the exact boundary", () => {
  assert.deepEqual(recoveryWindow(100n, 9n, 108n, true), { abortAt: 109n, available: false });
  assert.equal(recoveryWindow(100n, 9n, 109n, true).available, true);
  assert.equal(recoveryWindow(0n, 9n, 110n, true).available, false);
});

test("a stalled unwrap cannot be aborted even well past the time condition", () => {
  assert.deepEqual(recoveryWindow(100n, 86400n, 999999n, false), { abortAt: 86500n, available: false });
});

test("distinguish aborts from a finalized raise that missed its minimum", () => {
  assert.equal(refundReason(0n, 0n, 10n), "Stalled close cancelled");
  assert.equal(refundReason(123n, 0n, 10n), "Minimum missed");
  assert.equal(refundReason(123n, 10n, 10n), "Launch cancelled");
});

test("a raise that seals its failures gives one reason for both minimums, because the contract gives none", () => {
  const reason = refundReason(123n, 0n, 10n, { sealed: true });
  assert.equal(reason, "A minimum was not met");
  assert.equal(refundReason(0n, 0n, 10n, { sealed: true }), "Stalled close cancelled");
  assert.equal(refundReason(123n, 10n, 10n, { sealed: true }), "Launch cancelled");
  assert.equal(refundReason(123n, 0n, 10n, { crowdFailed: true }), "Minimum crowd not met");
});

test("the pool takes the hard cap at most, and what is above it goes back", () => {
  assert.deepEqual(splitTotal(9n, 5n), { pool: 5n, excess: 4n });
  assert.deepEqual(splitTotal(5n, 5n), { pool: 5n, excess: 0n });
  assert.deepEqual(splitTotal(3n, 5n), { pool: 3n, excess: 0n });
});
