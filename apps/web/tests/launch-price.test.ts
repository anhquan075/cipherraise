import assert from "node:assert/strict";
import { test } from "node:test";
import { POOL_UNITS, contributorUnits, launchPrice, pricePerMillion } from "../src/lib/launch-price.ts";

const cap = 3_000_000_000n;

test("contributors pay the pool's opening price when the creator keeps nothing", () => {
  assert.deepEqual(launchPrice({ revealedTotal: 2_571_450_157n, hardCap: cap, reservedUnits: POOL_UNITS }), {
    poolQuote: 2_571_450_157n,
    samePrice: true,
    premiumBps: 0,
  });
});

test("a raise above its maximum is priced at the maximum, because the rest is returned", () => {
  const price = launchPrice({ revealedTotal: 4_072_132_245n, hardCap: cap, reservedUnits: POOL_UNITS });
  assert.equal(price?.poolQuote, cap);
  assert.equal(price?.samePrice, true);
});

test("a creator share makes contributors pay more per token than the pool", () => {
  const price = launchPrice({ revealedTotal: cap, hardCap: cap, reservedUnits: 400_000_000_000_000n });
  assert.equal(price?.samePrice, false);
  assert.equal(price?.premiumBps, 2500);
});

test("there is no price before the launch", () => {
  assert.equal(launchPrice({ revealedTotal: cap, hardCap: cap, reservedUnits: 0n }), null);
  assert.equal(launchPrice({ revealedTotal: 0n, hardCap: cap, reservedUnits: POOL_UNITS }), null);
});

test("the price is shown per million tokens", () => {
  assert.equal(pricePerMillion(2_571_450_157n, POOL_UNITS), 5_142_900n);
  assert.equal(pricePerMillion(2_000_000_000n, POOL_UNITS), 4_000_000n);
  assert.equal(pricePerMillion(cap, 400_000_000_000_000n), 7_500_000n);
});

test("a creator share comes out of the contributors' half", () => {
  assert.equal(contributorUnits(0), POOL_UNITS);
  assert.equal(contributorUnits(2000), 400_000_000_000_000n);
});
