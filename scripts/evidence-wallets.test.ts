import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { generatePrivateKey } from "viem/accounts";
import { evidenceWallets } from "./evidence-wallets.ts";

test("test accounts resume only with the original signer, salt and count", t => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const signer = generatePrivateKey();
  assert.throws(() => evidenceWallets(dir, signer, 3, true), /Restore/);
  const accounts = evidenceWallets(dir, signer, 3, false);
  assert.equal(new Set(accounts).size, 3);
  assert.ok(evidenceWallets(dir, signer, 3, true).every((key, i) => key === accounts[i]));
  const record = readFileSync(join(dir, "accounts.private.json"), "utf8");
  assert.ok([signer, ...accounts].every(key => !record.includes(key.slice(2))));
  assert.throws(() => evidenceWallets(dir, generatePrivateKey(), 3, true), /Wrong signer/);
  assert.throws(() => evidenceWallets(dir, signer, 2, true), /wallet count/);
});
