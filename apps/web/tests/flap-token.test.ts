import assert from "node:assert/strict";
import { test } from "node:test";
import { getAddress, keccak256, toHex, type Address, type Hex } from "viem";
import { searchTokenSalt, tokenPredictor } from "../src/lib/flap-token.ts";

const PORTAL = "0x000042108465206185A077Edc3F3fd2b49060000" as Address;
const TOKEN_IMPL = "0x7777c57ff7dc441c1715b2e36fa581c48B782222" as Address;
// Matches after about 40k attempts, which keeps the string reference search quick.
const SEED_BASE = (1n << 64n) - 1n;

// The string-based search the worker ran before the bytes fast path.
function referenceSearch(portal: Address, tokenImpl: Address, seedBase: bigint) {
  const predict = tokenPredictor(portal, tokenImpl);
  for (let i = 0n; ; i++) {
    const salt: Hex = keccak256(toHex(seedBase + i));
    const predictedToken = predict(salt);
    if (predictedToken.toLowerCase().endsWith("7777")) return { salt, predictedToken, attempts: Number(i + 1n) };
  }
}

test("searchTokenSalt picks the same salt, address and attempt count as the string search", () => {
  const expected = referenceSearch(PORTAL, TOKEN_IMPL, SEED_BASE);
  const actual = searchTokenSalt(PORTAL, TOKEN_IMPL, SEED_BASE);
  assert.deepEqual(actual, expected);
  assert.equal(actual.predictedToken, getAddress(actual.predictedToken));
  assert.ok(actual.predictedToken.toLowerCase().endsWith("7777"));
});

test("searchTokenSalt reports progress every progressEvery attempts before the match", () => {
  const seen: number[] = [];
  const { attempts } = searchTokenSalt(PORTAL, TOKEN_IMPL, SEED_BASE, (n) => seen.push(n), 1000);
  const expected = Array.from({ length: Math.floor((attempts - 1) / 1000) }, (_, k) => (k + 1) * 1000);
  assert.deepEqual(seen, expected);
});
