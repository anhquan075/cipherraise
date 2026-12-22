import assert from "node:assert/strict";
import { test } from "node:test";
import { crowdContribution } from "../apps/web/src/lib/standard-wrap.ts";
import { MAX_SALE_SECONDS } from "../apps/web/src/lib/raise-form-validation.ts";
import { openRaiseTerms, raiseTerms } from "./evidence-terms.ts";

// The rule `initialize` applies in ConfidentialCrowdLauncher.sol.
const accepted = (t: Pick<ReturnType<typeof raiseTerms>, "minRaise" | "hardCap" | "walletCap" | "minContributors">) =>
  t.hardCap >= t.minRaise && t.walletCap <= t.hardCap
  && (t.minContributors < 2 || t.walletCap * BigInt(t.minContributors - 1) < t.hardCap);

test("the contract accepts the terms of every mode", () => {
  for (const [mode, wallets] of [["launch", 3], ["refund", 3], ["crowd", 5], ["crowd-miss", 3]] as const) {
    assert.ok(accepted(raiseTerms(mode, wallets)), mode);
  }
});

test("each wallet can stay under the wallet limit and still reach the total", () => {
  for (const [mode, wallets] of [["crowd", 3], ["crowd", 5], ["crowd-miss", 3], ["crowd-miss", 4]] as const) {
    const t = raiseTerms(mode, wallets);
    assert.ok(BigInt(Math.floor(t.high / wallets) + 1) * 1_000_000n <= t.walletCap, `${mode} ${wallets}`);
  }
});

test("a crowd run has enough wallets to pass, and a crowd-miss run has too few", () => {
  assert.ok(raiseTerms("crowd", 5).minContributors <= 5);
  assert.ok(raiseTerms("crowd-miss", 3).minContributors > 3);
  assert.throws(() => raiseTerms("crowd", 2), /at least 3 wallets/);
  assert.throws(() => raiseTerms("crowd-miss", 5), /fewer than 5 wallets/);
});

test("a crowd-miss total is above the minimum raise, so only the crowd check can refund it", () => {
  const t = raiseTerms("crowd-miss", 3);
  assert.ok(BigInt(t.low) * 1_000_000n > t.minRaise);
});

test("every crowd contribution is large enough for the contract to count its wallet", () => {
  for (const [mode, wallets] of [["crowd", 5], ["crowd-miss", 3]] as const) {
    const t = raiseTerms(mode, wallets);
    const countedUnit = t.minRaise / BigInt(t.minContributors * 4);
    assert.ok(BigInt(Math.floor(t.low / wallets)) * 1_000_000n >= countedUnit, mode);
  }
});

test("the open raise lasts as long as the contract allows and accepts its own terms", () => {
  assert.ok(accepted(openRaiseTerms));
  assert.equal(openRaiseTerms.saleDuration, MAX_SALE_SECONDS);
});

test("the minimum crowd fills the open raise when each visitor keeps the smallest suggested amount", () => {
  const smallest = BigInt(crowdContribution(openRaiseTerms, () => 0)) * 1_000_000n;
  assert.ok(smallest * BigInt(openRaiseTerms.minContributors) >= openRaiseTerms.minRaise);
  assert.equal(openRaiseTerms.walletCap, 2_000_000_000n, "one press of Mint 2,000 test USD covers the suggested wrap");
  assert.ok(openRaiseTerms.hardCap >= openRaiseTerms.walletCap * 100n, "a hundred full wallets fit");
});
