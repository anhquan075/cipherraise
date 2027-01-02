import assert from "node:assert/strict";
import { test } from "node:test";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { hiddenLimits, privateList } from "../src/lib/current-runs.ts";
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

test("the run with a private list is listed third, as our own wallets", () => {
  assert.equal(recordedRaises[2]?.address, privateList.launcher);
  assert.equal(recordedRaises[2]?.flapToken, privateList.token);
  assert.match(recordedRaises[2]!.note, /^Run 29 · Private list/);
});

test("the run with hidden price limits is listed second, and its note says it is a prototype with our wallets", () => {
  assert.equal(recordedRaises[1]?.address, hiddenLimits.launcher);
  assert.equal(recordedRaises[1]?.flapToken, hiddenLimits.token);
  assert.match(recordedRaises[1]!.note, /^Run 27 · .*price-v0\.1\.0/);
});

test("no two featured raises share a symbol, because the search opens a raise by its symbol", () => {
  assert.equal(new Set(recordedRaises.map(({ symbol }) => symbol)).size, recordedRaises.length);
});

test("no featured raise can be read by one subtraction from its public total", () => {
  for (const raise of recordedRaises) assert.ok(raise.contributorCount >= 3n, raise.name);
  const retired = [deployment.cipherraise.livePhase3E2E.run1.launcher, deployment.cipherraise.livePhase3E2E.run2.launcher];
  for (const { address } of recordedRaises) assert.ok(!retired.includes(address));
});

test("every raise that launched on Flap names its token, and no other raise does", () => {
  const fork = recordedRaises.filter(({ version }) => version === deployment.openfour.version);
  for (const raise of recordedRaises) {
    const onFlap = raise.outcome === "Launched" && !fork.includes(raise);
    // Flap's vanity salt ends every one of these token addresses in 7777.
    if (onFlap) assert.match(raise.flapToken ?? "", /^0x[0-9a-fA-F]{36}7777$/, raise.name);
    else assert.equal(raise.flapToken, undefined, raise.name);
  }
});
