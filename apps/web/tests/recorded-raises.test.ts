import assert from "node:assert/strict";
import { test } from "node:test";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { currentRaise, largeRaise, recordedRaises, refundedRaise } from "../src/lib/recorded-raises.ts";

test("featured raises lead with the current contracts and say so when one is older", () => {
  const current = [deployment.cipherraise.version, deployment.openfour.version];
  assert.ok(current.includes(currentRaise.version));
  assert.ok(current.includes(refundedRaise.version));
  assert.equal(recordedRaises[0], currentRaise);
  for (const raise of recordedRaises) {
    if (current.includes(raise.version)) continue;
    assert.match(raise.note, new RegExp(raise.version.replaceAll(".", "\\.")), raise.name);
  }
});

test("the large crowd is listed, and its note says the wallets are ours", () => {
  assert.equal(largeRaise.contributorCount, 50n);
  assert.ok(recordedRaises.includes(largeRaise));
  assert.match(largeRaise.name, /test wallets/);
  assert.match(largeRaise.note, /test wallets/);
});

test("no featured raise can be read by one subtraction from its public total", () => {
  for (const raise of recordedRaises) assert.ok(raise.contributorCount >= 3n, raise.name);
  const retired = [deployment.cipherraise.livePhase3E2E.run1.launcher, deployment.cipherraise.livePhase3E2E.run2.launcher];
  for (const { address } of recordedRaises) assert.ok(!retired.includes(address));
});
