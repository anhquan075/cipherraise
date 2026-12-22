import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { auditedRun, withRecordedWallets } from "../src/lib/audited-run.ts";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { buildProofRows, PROOF_SPECS, proofHashes } from "../src/lib/proof-ledger.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../evidence/testnet-run-15-auditor/${name}`, import.meta.url), "utf8"));

test("the audited example is the recorded run, and every wallet it marks as read was read exactly", () => {
  const { launcher, auditor, wallets } = read("addresses.json");
  const run = read("run.json");
  assert.deepEqual([auditedRun.launcher, auditedRun.auditor, auditedRun.wallets], [launcher, auditor, wallets]);
  assert.deepEqual(run.auditorRead, { A: true, B: true, C: true });
  assert.equal(run.nonAuditorRefused, true);
  assert.equal(run.site, "https://cipherraise.vercel.app");
  const sent = Object.fromEntries(read("transactions.json").map((t: { wallet: string; step: string; hash: string }) => [`${t.wallet}.${t.step}`, t.hash]));
  for (const [step, hash] of Object.entries(auditedRun.txHashes)) assert.equal(hash, sent[step], step);
});

test("the public record of the run holds no amount", () => {
  assert.deepEqual(Object.keys(auditedRun).sort(), ["auditor", "launcher", "txHashes", "wallets"]);
  assert.doesNotMatch(JSON.stringify(read("run.json")), /amount|share/i);
});

test("the auditor view keeps the example's wallets after the node drops their events", () => {
  const [a, b, c] = auditedRun.wallets;
  assert.deepEqual(withRecordedWallets(auditedRun.launcher, []), [a, b, c]);
  assert.deepEqual(withRecordedWallets(auditedRun.launcher, [b.toLowerCase() as `0x${string}`]), [b.toLowerCase(), a, c]);
  assert.deepEqual(withRecordedWallets(auditedRun.auditor, []), []);
});

test("both results moved to Shown on testnet, and the outside-wallet gap stays open", () => {
  const rows = buildProofRows(proofHashes(deployment));
  for (const id of ["live-flow", "auditor-read"]) {
    const row = rows.find((r) => r.id === id);
    assert.equal(row?.status, "testnet", id);
    assert.ok(row!.receipts.length > 0, id);
    assert.match(row!.note!, /scripted/);
  }
  const open = PROOF_SPECS.filter((s) => s.status === "open").map((s) => s.claim).join("\n");
  assert.match(open, /outside the team/);
  assert.doesNotMatch(open, /Auditor page|whole flow/);
});
