import assert from "node:assert/strict";
import { test } from "node:test";
import { crowdContribution } from "../apps/web/src/lib/standard-wrap.ts";
import { MAX_SALE_SECONDS } from "../apps/web/src/lib/raise-form-validation.ts";
import { randomInt } from "node:crypto";
import { poolAtLevel } from "../apps/web/src/lib/price-limit.ts";
import { clearingOf, drawPriceRun, forEachLimit, openRaiseTerms, raiseTerms } from "./evidence-terms.ts";

const TOKEN = 1_000_000n;

// The rule `initialize` applies in ConfidentialCrowdLauncher.sol.
const accepted = (t: Pick<ReturnType<typeof raiseTerms>, "minRaise" | "hardCap" | "walletCap" | "minContributors">) =>
  t.hardCap >= t.minRaise && t.walletCap <= t.hardCap;

test("the contract accepts the terms of every mode", () => {
  for (const [mode, wallets] of [["launch", 3], ["refund", 3], ["crowd", 5], ["crowd-miss", 3], ["oversubscribed", 3]] as const) {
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

test("an oversubscribed total is always above the hard cap, and no wallet passes its own limit", () => {
  for (const wallets of [3, 4, 5]) {
    const t = raiseTerms("oversubscribed", wallets);
    assert.ok(BigInt(t.low) * TOKEN > t.hardCap);
    assert.ok(BigInt(Math.floor(t.high / wallets) + 1) * TOKEN <= t.walletCap);
    assert.ok(BigInt(Math.floor(t.low / wallets)) * TOKEN >= t.minRaise / BigInt(t.minContributors * 4));
  }
  assert.throws(() => raiseTerms("oversubscribed", 2), /at least 3 wallets/);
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

test("the large-crowd terms fit every wallet's draw and need most of the wallets", () => {
  for (const wallets of [30, 50, 100]) {
    const t = raiseTerms("large-crowd", wallets);
    assert.ok(accepted(t), `${wallets} wallets`);
    assert.equal(t.minContributors, 30);
    assert.ok(BigInt(t.low) * TOKEN >= t.minRaise, "the smallest total still fills the raise");
    assert.ok(BigInt(t.high) * TOKEN <= t.hardCap, "the largest total stays under the cap");
    // Each wallet draws from low / wallets to high / wallets.
    assert.ok(BigInt(Math.floor(t.low / wallets)) * TOKEN >= t.minRaise / BigInt(t.minContributors * 4), "every wallet counts");
    assert.ok(BigInt(Math.floor(t.high / wallets) + 1) * TOKEN <= t.walletCap, "every wallet is under its limit");
    assert.ok(t.high >= t.low * 5, "amounts differ widely");
  }
  assert.throws(() => raiseTerms("large-crowd", 29), /at least 30 wallets/);
});

test("work on many wallets runs a few at a time, and the first failure is reported after the others stop", async () => {
  let active = 0, peak = 0;
  const done: number[] = [];
  const work = async (i: number) => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 2));
    active--;
    if (i === 3) throw new Error("wallet 4 failed");
    done.push(i);
  };
  await assert.rejects(forEachLimit(12, 4, work), /wallet 4 failed/);
  assert.equal(peak, 4);
  assert.equal(active, 0, "nothing is left running");
  assert.ok(done.length < 11, "no new wallet starts after a failure");
  done.length = 0;
  await forEachLimit(3, 4, async (i) => { done.push(i); });
  assert.deepEqual(done, [0, 1, 2]);
});

test("a dividends run uses the crowd terms and has all five wallets its recording names", () => {
  assert.deepEqual(raiseTerms("dividends", 5), raiseTerms("crowd", 5));
  assert.throws(() => raiseTerms("dividends", 4), /exactly 5 wallets/);
  assert.throws(() => raiseTerms("dividends", 6), /exactly 5 wallets/);
});

test("the contract accepts the terms of both hidden-limit modes, and each needs its own number of wallets", () => {
  for (const [mode, wallets] of [["price", 5], ["price-miss", 3]] as const) {
    const t = raiseTerms(mode, wallets);
    assert.ok(accepted(t), mode);
    assert.ok(BigInt(Math.ceil(t.high / wallets)) * TOKEN <= t.walletCap, `${mode}: no wallet passes its limit`);
    assert.ok(BigInt(Math.floor(t.low / wallets)) * TOKEN >= t.minRaise / BigInt(t.minContributors * 4), `${mode}: every wallet counts`);
    assert.throws(() => raiseTerms(mode, 4), /exactly/);
  }
});

test("a price run always has four buyers, one wallet below the price, and money above the pool", () => {
  const t = raiseTerms("price", 5);
  const losers = new Set<number>();
  for (let i = 0; i < 200; i++) {
    const drawn = drawPriceRun("price", 5, (max) => randomInt(max));
    const end = clearingOf(t, drawn)!;
    assert.ok(end.level > 0 && end.demand > poolAtLevel(t, end.level));
    assert.equal(drawn.filter((w) => w.level < end.level).length, 1);
    losers.add(drawn.findIndex((w) => w.level < end.level));
  }
  assert.equal(losers.size, 5, "any wallet can be the one that loses");
});

test("a price-miss run fills no level, although every wallet counts", () => {
  const t = raiseTerms("price-miss", 3);
  for (let i = 0; i < 200; i++) {
    const drawn = drawPriceRun("price-miss", 3, (max) => randomInt(max));
    assert.equal(clearingOf(t, drawn), null);
    assert.ok(drawn.reduce((sum, w) => sum + w.amount, 0n) < t.minRaise, "the money is what is missing");
  }
});

test("the clearing level is the highest one that fills from enough wallets", () => {
  const t = raiseTerms("price", 5);
  const all = (...pairs: [number, number][]) => pairs.map(([amount, level]) => ({ amount: BigInt(amount) * TOKEN, level }));
  // 4,000 at level 3 or higher fills its pool of 3,500. The next pool, 4,000, is filled by 3,000 only.
  assert.deepEqual(clearingOf(t, all([1000, 3], [1000, 7], [1000, 7], [1000, 7])), { level: 3, demand: 4_000n * TOKEN });
  // Two wallets have the money for level 7 but are too few.
  assert.equal(clearingOf({ ...t, walletCap: t.hardCap }, all([5500, 7], [5500, 7])), null);
});
