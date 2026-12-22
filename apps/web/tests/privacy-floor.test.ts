import assert from "node:assert/strict";
import { test } from "node:test";
import { FLOOR_ALWAYS_PUBLIC, PRIVACY_FLOOR_WIDER_FROM, readPrivacyFloor } from "../src/lib/privacy-floor.ts";

const reading = (contributorCount: number, state = 0) => readPrivacyFloor({ state, contributorCount: BigInt(contributorCount) });

test("no wallets: not started, nothing lit", () => {
  const r = reading(0);
  assert.equal(r.level, "empty");
  assert.equal(r.filled, 0);
});

test("one wallet is exposed: the published total is its amount", () => {
  const r = reading(1);
  assert.equal(r.level, "exposed");
  assert.equal(r.filled, 1);
  assert.match(r.headline, /^One wallet has tried\./);
  assert.match(r.inference, /is its amount/);
});

test("two to four wallets are thin, and the subtraction attack is named", () => {
  for (const n of [2, 3, PRIVACY_FLOOR_WIDER_FROM - 1]) {
    const r = reading(n);
    assert.equal(r.level, "thin", `${n} wallets`);
    assert.equal(r.filled, 2);
    assert.match(r.headline, new RegExp(`^${n} wallets have tried\\.`));
    assert.match(r.inference, /subtract/);
  }
});

test("five or more wallets are wider, and the count is still called an upper bound", () => {
  for (const n of [PRIVACY_FLOOR_WIDER_FROM, 10, 500]) {
    const r = reading(n);
    assert.equal(r.level, "wider", `${n} wallets`);
    assert.equal(r.filled, 3);
    assert.match(r.inference, /refused attempts/);
  }
});

test("wording follows whether the total has been published", () => {
  assert.match(reading(1, 0).inference, /published when the raise closes/);
  assert.match(reading(1, 2).inference, /published pool total/);
  assert.match(reading(1, 4).inference, /published pool total/);
});

test("the meter never calls the count contributors or claims anonymity", () => {
  for (const n of [0, 1, 2, 4, 5, 10]) {
    const r = reading(n);
    const text = `${r.label} ${r.headline} ${r.inference}`;
    assert.doesNotMatch(text, /contributors/i, `${n} wallets`);
    assert.doesNotMatch(text, /anonymous|private crowd|safe\b|secure\b/i, `${n} wallets`);
  }
});

test("facts that hold at every size state that addresses and wrap amounts are public", () => {
  const all = FLOOR_ALWAYS_PUBLIC.map((f) => `${f.title} ${f.text}`).join(" ");
  assert.match(all, /addresses are public/i);
  assert.match(all, /Transfer event/);
  assert.match(all, /refused/);
});

test("a failed raise that sealed its total never published one, so nothing can be subtracted from it", () => {
  for (const n of [1, 3, 6]) {
    const r = readPrivacyFloor({ state: 2, contributorCount: BigInt(n), totalSealed: true });
    assert.match(r.inference, /stayed sealed/);
    assert.doesNotMatch(r.inference, /published pool total|subtract/);
  }
  assert.match(reading(3, 2).inference, /the published pool total/);
});

test("while the crowd is being checked the total is not described as published", () => {
  assert.doesNotMatch(reading(3, 5).inference, /the published pool total/);
});

test("while too few wallets have tried an open raise with a minimum crowd, it says the total would stay sealed", () => {
  for (const n of [0, 1, 2]) {
    const r = readPrivacyFloor({ state: 0, contributorCount: BigInt(n), minContributors: 3 });
    assert.match(r.inference, /fewer than 3 wallets count.*stays sealed.*refund/, `${n} wallets`);
    assert.doesNotMatch(r.inference, /subtract|is its amount|reveals that amount/);
    assert.notEqual(r.level, "exposed");
  }
  // Enough wallets have tried, so the total may be opened and the usual warning applies again.
  assert.match(readPrivacyFloor({ state: 0, contributorCount: 3n, minContributors: 3 }).inference, /subtract/);
  assert.match(readPrivacyFloor({ state: 0, contributorCount: 2n, sealsFailures: true }).inference, /if the raise succeeds/);
  assert.match(readPrivacyFloor({ state: 0, contributorCount: 5n, sealsFailures: true }).inference, /if the raise succeeds/);
  assert.match(readPrivacyFloor({ state: 0, contributorCount: 1n, minContributors: 0 }).inference, /is its amount/);
});
