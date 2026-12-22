import { parseAbiItem, type AbiEvent, type Address, type PublicClient } from "viem";

const CONTRIBUTED_EVENT = parseAbiItem("event Contributed(address indexed contributor)");

/** Public BSC Testnet RPCs refuse log ranges much wider than this. */
const LOG_CHUNK_BLOCKS = 10_000n;

/** Windows requested at once; enough to cut wait time without tripping public RPC rate limits. */
const LOG_BATCH_SIZE = 4;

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
  const windows = logWindows(head, maxChunks);
  const chunks: Address[][] = [];

  for (let start = 0; start < windows.length; start += LOG_BATCH_SIZE) {
    const batch = windows.slice(start, start + LOG_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(({ from, to }) =>
        publicClient.getLogs({ address: launcher, event: CONTRIBUTED_EVENT, fromBlock: from, toBlock: to }),
      ),
    );
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === "rejected") {
        const err = result.reason;
        const text = `${(err as { details?: string }).details ?? ""} ${(err as Error).message ?? ""}`;
        return finish(chunks, batch[i].to + 1n, /pruned|history/i.test(text) ? "pruned" : "error");
      }
      chunks.push(result.value.map((log) => log.args.contributor as Address));
    }
  }
  const oldest = windows[windows.length - 1];
  return finish(chunks, oldest ? oldest.from : head + 1n, "limit");
}

/** Block ranges to read, newest first, each at most `LOG_CHUNK_BLOCKS` wide, ending at genesis or `maxChunks`. */
function logWindows(head: bigint, maxChunks: number): { from: bigint; to: bigint }[] {
  const windows: { from: bigint; to: bigint }[] = [];
  let to = head;
  while (windows.length < maxChunks) {
    const from = to >= LOG_CHUNK_BLOCKS - 1n ? to - (LOG_CHUNK_BLOCKS - 1n) : 0n;
    windows.push({ from, to });
    if (from === 0n) break;
    to = from - 1n;
  }
  return windows;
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

export const LAUNCHER_CREATED_EVENT = parseAbiItem(
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
);

export const OPENFOUR_LAUNCHER_CREATED_EVENT = parseAbiItem(
  "event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter)",
);

/**
 * Lists every launcher `factory` created, reading its creation `event` (which must have a `launcher` argument) forwards
 * from the factory's deployment block to `until` or the chain head, returned as `scannedTo`. Throws if any window fails,
 * so a caller never mistakes a partial list for the full set.
 */
export async function scanFactoryLaunchers(
  publicClient: PublicClient,
  factory: Address,
  fromBlock: bigint,
  event: AbiEvent = LAUNCHER_CREATED_EVENT,
  until?: bigint,
): Promise<{ launchers: Address[]; scannedTo: bigint }> {
  const latest = await publicClient.getBlockNumber();
  const head = until !== undefined && until < latest ? until : latest;
  const windows: { from: bigint; to: bigint }[] = [];
  for (let from = fromBlock; from <= head; from += LOG_CHUNK_BLOCKS) {
    const to = from + LOG_CHUNK_BLOCKS - 1n;
    windows.push({ from, to: to < head ? to : head });
  }
  const launchers: Address[] = [];
  for (let start = 0; start < windows.length; start += LOG_BATCH_SIZE) {
    const batch = windows.slice(start, start + LOG_BATCH_SIZE);
    const results = await Promise.all(
      batch.map(({ from, to }) =>
        publicClient.getLogs({ address: factory, event, fromBlock: from, toBlock: to }),
      ),
    );
    for (const logs of results) {
      for (const log of logs) {
        const launcher = (log.args as { launcher?: Address }).launcher;
        if (log.address.toLowerCase() === factory.toLowerCase() && launcher) launchers.push(launcher);
      }
    }
  }
  return { launchers, scannedTo: head };
}
