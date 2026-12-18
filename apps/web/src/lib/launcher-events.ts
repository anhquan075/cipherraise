import { parseAbiItem, type Address, type PublicClient } from "viem";

const CONTRIBUTED_EVENT = parseAbiItem("event Contributed(address indexed contributor)");

/** Public BSC Testnet RPCs refuse log ranges much wider than this. */
const LOG_CHUNK_BLOCKS = 10_000n;

export interface ContributedScan {
  /** Wallets that sent to the raise, accepted or not, oldest first, each listed once. */
  wallets: Address[];
  /** First block that was read. Wallets that tried before it are not in the list. */
  scannedFrom: bigint;
  /** Why the scan stopped: it hit the block limit, or the node no longer holds older history. */
  stoppedBy: "limit" | "pruned" | "error";
}

/**
 * Lists wallets that tried to contribute by reading `Contributed` events backwards from the chain head. A public
 * node keeps only part of the history, so this can miss early wallets; the result says where it stopped so the
 * page can say so instead of presenting a partial list as complete.
 */
export async function scanContributedWallets(
  publicClient: PublicClient,
  launcher: Address,
  maxChunks = 24,
): Promise<ContributedScan> {
  const head = await publicClient.getBlockNumber();
  const chunks: Address[][] = [];
  let to = head;
  let stoppedBy: ContributedScan["stoppedBy"] = "limit";

  for (let i = 0; i < maxChunks && to >= 0n; i++) {
    const from = to >= LOG_CHUNK_BLOCKS - 1n ? to - (LOG_CHUNK_BLOCKS - 1n) : 0n;
    try {
      const logs = await publicClient.getLogs({ address: launcher, event: CONTRIBUTED_EVENT, fromBlock: from, toBlock: to });
      chunks.push(logs.map((log) => log.args.contributor as Address));
    } catch (err) {
      const text = `${(err as { details?: string }).details ?? ""} ${(err as Error).message ?? ""}`;
      stoppedBy = /pruned|history/i.test(text) ? "pruned" : "error";
      return finish(chunks, to + 1n, stoppedBy);
    }
    if (from === 0n) return finish(chunks, 0n, "limit");
    to = from - 1n;
  }
  return finish(chunks, to + 1n, stoppedBy);
}

/** Chunks were read newest first; the list is returned oldest first with each wallet once. */
function finish(chunks: Address[][], scannedFrom: bigint, stoppedBy: ContributedScan["stoppedBy"]): ContributedScan {
  const seen = new Set<string>();
  const wallets: Address[] = [];
  for (const chunk of [...chunks].reverse()) {
    for (const wallet of chunk) {
      const key = wallet.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        wallets.push(wallet);
      }
    }
  }
  return { wallets, scannedFrom, stoppedBy };
}
