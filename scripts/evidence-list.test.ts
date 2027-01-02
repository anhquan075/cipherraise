import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { toHex } from "viem";
import { evidenceMembers, listSpots } from "./evidence-list.ts";
import { raiseTerms } from "./evidence-terms.ts";

test("a run keeps its members, and refuses to draw new ones after it has started", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "members-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => evidenceMembers(dir, 8, true), /member record/);
  const members = evidenceMembers(dir, 8, false);
  assert.equal(new Set(members.map((m) => m.code)).size, 8);
  assert.deepEqual(evidenceMembers(dir, 8, true), members);
  assert.throws(() => evidenceMembers(dir, 9, true), /8 members, not 9/);
  assert.equal(statSync(join(dir, "members.private.json")).mode & 0o077, 0);
});

test("a member's code is found wherever a transaction carries it", () => {
  const code = "517355551482171669632060017880475846767409904904504834407545088878839146362";
  const word = toHex(BigInt(code), { size: 32 });
  const clean = { where: "tx 1", hex: `0xabcdef01${"00".repeat(64)}` };
  assert.deepEqual(listSpots([clean], [code]), []);
  assert.deepEqual(listSpots([clean, { where: "tx 2 log 0", hex: `0x01${word.slice(2).toUpperCase()}ff` }], ["7", code]), ["member 2 in tx 2 log 0"]);
});

test("a whitelist run uses the terms and the five wallets of a dividends run", () => {
  assert.deepEqual(raiseTerms("whitelist", 5), raiseTerms("dividends", 5));
  assert.throws(() => raiseTerms("whitelist", 4), /exactly 5 wallets/);
});
