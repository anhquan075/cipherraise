import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicClient } from "viem";
import { AUDITED, FAILED_RAISES, runJudgeChecks, SHARED } from "../src/lib/judge-checks.ts";

const AMOUNT = `0x${"a".repeat(64)}`;
/** The chain as it is today: only the auditor may read, the shared view is revoked, and failed totals are 0. */
const answers = (changes: Record<string, unknown> = {}) => ({
  contributions: () => AMOUNT,
  persistAllowed: (_: string, [, who]: [string, string]) => who === AUDITED.auditor,
  isAllowedForDecryption: () => false,
  getUserDecryptionDelegationExpirationDate: () => 0n,
  revealedTotal: () => 0n,
  ...changes,
});
const client = (table: Record<string, unknown>) => ({
  async readContract({ address, functionName, args }: { address: string; functionName: string; args: unknown[] }) {
    return (table[functionName] as (...a: unknown[]) => unknown)(address, args);
  },
  async simulateContract() { throw new Error("fetch failed"); },
}) as unknown as PublicClient;
const status = async (table: Record<string, unknown>) =>
  Object.fromEntries((await runJudgeChecks(client(table))).map((check) => [check.id, check.status]));

test("each check passes on its own answer, and an unanswered one is not checked", async () => {
  assert.deepEqual(await status(answers()), { auditor: "pass", shared: "pass", money: "pass", crowd: "pass", outsider: "skipped" });
});

test("a readable amount, a live permission or a published total is a fail", async () => {
  assert.equal((await status(answers({ persistAllowed: () => true }))).auditor, "fail");
  assert.equal((await status(answers({ isAllowedForDecryption: () => true }))).auditor, "fail");
  assert.equal((await status(answers({ getUserDecryptionDelegationExpirationDate: () => 99n }))).shared, "fail");
  assert.equal((await status(answers({ revealedTotal: (at: string) => at === FAILED_RAISES.money ? 5n : 0n }))).money, "fail");
});

test("one failed read leaves the other answers standing", async () => {
  const down = answers({ revealedTotal: (at: string) => { if (at === FAILED_RAISES.crowd) throw new Error("timeout"); return 0n; } });
  assert.deepEqual(await status(down), { auditor: "pass", shared: "pass", money: "pass", crowd: "skipped", outsider: "skipped" });
});

test("an empty contribution slot proves nothing, so it is not a pass", async () => {
  const result = await status(answers({ contributions: (at: string) => at === SHARED.launcher ? AMOUNT : `0x${"0".repeat(64)}` }));
  assert.equal(result.auditor, "fail");
});
