import type { Address } from "viem";
import recorded from "../data/flap-run-15.json" with { type: "json" };

/** Run 15: three scripted wallets on the live site, with an auditor who read their contributions on the Auditor page. */
export const auditedRun = recorded as { launcher: Address; auditor: Address; wallets: Address[]; txHashes: Record<string, string> };

/** Public nodes drop old events, so the example raise keeps its own wallets in the auditor view. */
export function withRecordedWallets(launcher: Address, found: Address[]): Address[] {
  if (launcher.toLowerCase() !== auditedRun.launcher.toLowerCase()) return found;
  const seen = new Set(found.map((wallet) => wallet.toLowerCase()));
  return [...found, ...auditedRun.wallets.filter((wallet) => !seen.has(wallet.toLowerCase()))];
}
