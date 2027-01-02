import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toHex } from "viem";
import type { Member } from "../apps/web/src/lib/member-list.ts";
import { newMember } from "../apps/web/src/lib/private-whitelist.ts";

/** The members of a recorded raise with a private list. The file holds their secrets, and git ignores it. */
export function evidenceMembers(dir: string, count: number, started: boolean): Member[] {
  const file = join(dir, "members.private.json");
  if (!existsSync(file)) {
    if (started) throw new Error("Restore the original member record before resuming");
    writeFileSync(file, JSON.stringify(Array.from({ length: count }, () => newMember())), { flag: "wx", mode: 0o600 });
  }
  const members = JSON.parse(readFileSync(file, "utf8")) as Member[];
  if (members.length !== count) throw new Error(`this run has ${members.length} members, not ${count}`);
  return members;
}

/** Where a member's code appears in what the run left on chain. The answer names members by number, never by code. */
export function listSpots(blobs: { where: string; hex: string }[], codes: string[]): string[] {
  const words = codes.map((code) => toHex(BigInt(code), { size: 32 }).slice(2));
  return blobs.flatMap(({ where, hex }) =>
    words.flatMap((word, i) => (hex.toLowerCase().includes(word) ? [`member ${i + 1} in ${where}`] : [])));
}
