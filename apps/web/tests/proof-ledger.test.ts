import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildProofRows, problems, PROOF_SPECS, type ProofSpec } from "../src/lib/proof-ledger.ts";

const record = JSON.parse(readFileSync(new URL("../src/data/bsc-testnet.json", import.meta.url), "utf8"));
const realHashes: Record<string, string> = record.previousDeployments.v2_0_0.livePhase3E2E.txHashes;

test("the ledger built from the deployment record keeps every rule", () => {
  assert.deepEqual(problems(buildProofRows(realHashes, undefined, record.previousDeployments.v2_0_0.verification)), []);
});

test("every transaction key a testnet row names exists in the deployment record", () => {
  for (const spec of PROOF_SPECS) {
    if (spec.evidence.kind !== "tx") continue;
    for (const key of spec.evidence.keys) {
      assert.ok(realHashes[key], `missing in bsc-testnet.json: ${key}`);
    }
  }
});

test("a testnet row without a hash is reported", () => {
  const specs: ProofSpec[] = [
    { claim: "Launches", status: "testnet", evidence: { kind: "tx", keys: ["absent"] } },
  ];
  const found = problems(buildProofRows({}, specs));
  assert.equal(found.length, 1);
  assert.match(found[0], /no transaction hash/);
});

test("a malformed hash is reported", () => {
  const specs: ProofSpec[] = [
    { claim: "Launches", status: "testnet", evidence: { kind: "tx", keys: ["bad"] } },
  ];
  const found = problems(buildProofRows({ bad: "0x1234" }, specs));
  assert.match(found.join("\n"), /malformed hash/);
});

test("a tests row without a file and an open row without a reason are reported", () => {
  const rows = [
    { claim: "A", status: "tests" as const, hashes: [] },
    { claim: "B", status: "open" as const, hashes: [] },
  ];
  const found = problems(rows);
  assert.equal(found.length, 2);
});

test("a verification row with no links is reported, and the record lists eleven verified contracts", () => {
  const found = problems(buildProofRows(realHashes, undefined, { contracts: {} }));
  assert.equal(found.length, 1);
  assert.match(found[0], /no transaction hash/);
  assert.equal(Object.keys(record.previousDeployments.v2_0_0.verification.contracts).length, 11);
});

test("the ledger shows all three labels and never calls an open claim proven", () => {
  const rows = buildProofRows(realHashes, undefined, record.previousDeployments.v2_0_0.verification);
  const labels = new Set(rows.map((r) => r.status));
  assert.deepEqual([...labels].sort(), ["open", "testnet", "tests"]);
  for (const row of rows.filter((r) => r.status === "open")) assert.equal(row.hashes.length, 0);
});
