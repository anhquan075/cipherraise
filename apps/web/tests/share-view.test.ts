import assert from "node:assert/strict";
import { test } from "node:test";
import { zeroAddress, type Address } from "viem";
import { shareExpiry, shareProblem, shareStatus, sharedPath } from "../src/lib/share-view.ts";

const owner = "0x2F31447250C67f6e5C49364084ee96a921D53afA" as Address;
const viewer = "0xb713e326cd796458e6cF512De80965b695e2453C" as Address;
const launcher = "0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA" as Address;
const check = (input: Partial<Parameters<typeof shareProblem>[0]>) =>
  shareProblem({ viewer, owner, launcher, auditor: zeroAddress, ...input });

test("an ordinary address can be given access", () => {
  assert.equal(check({}), null);
  assert.equal(check({ viewer: ` ${viewer.toLowerCase()} ` }), null);
});

test("an address Zama's contract would reject is explained before the wallet opens", () => {
  assert.match(check({ viewer: "" })!, /40 characters/);
  assert.match(check({ viewer: "0x1234" })!, /40 characters/);
  assert.match(check({ viewer: owner.toLowerCase() })!, /your own/i);
  assert.match(check({ viewer: launcher })!, /raise/i);
  assert.match(check({ viewer: zeroAddress })!, /empty address/i);
});

test("the zero address with every digit f is refused too, because Zama reads it as every contract", () => {
  assert.match(check({ viewer: `0x${"f".repeat(40)}` })!, /cannot/i);
});

test("the named auditor cannot pass on every contributor's amounts", () => {
  assert.match(check({ auditor: owner.toLowerCase() as Address })!, /every contributor/i);
  assert.equal(check({ auditor: viewer }), null);
});

test("sharing ends exactly 1, 7 or 30 days later, on a whole second", () => {
  const now = new Date("2026-12-26T10:00:00.750Z");
  assert.equal(shareExpiry(now, 1).toISOString(), "2026-12-27T10:00:00.000Z");
  assert.equal(shareExpiry(now, 7).toISOString(), "2027-01-02T10:00:00.000Z");
  assert.equal(shareExpiry(now, 30).toISOString(), "2027-01-25T10:00:00.000Z");
});

test("the end date on chain tells active, ended and never shared apart", () => {
  const now = new Date("2026-12-26T10:00:00Z");
  const at = BigInt(now.getTime() / 1000);
  assert.deepEqual(shareStatus(0n, now), { kind: "none" });
  assert.deepEqual(shareStatus(at - 1n, now), { kind: "ended", until: new Date("2026-12-26T09:59:59Z") });
  assert.equal(shareStatus(at, now).kind, "ended");
  assert.deepEqual(shareStatus(at + 60n, now), { kind: "active", until: new Date("2026-12-26T10:01:00Z") });
  // Another app can share with no end date. That has no calendar date to show.
  assert.deepEqual(shareStatus(2n ** 64n - 1n, now), { kind: "active", until: null });
});

test("the link names the raise and the contributor", () => {
  assert.equal(sharedPath(launcher, owner), `/shared/${launcher}/${owner}`);
});
