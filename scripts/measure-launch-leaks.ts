// Read-only BSC Mainnet empirical leakage benchmark comparing public launches on
// Four.meme TokenManager2 and Flap Portal against CipherRaise's uniform-clearing FHE design.
//
//   pnpm exec tsx scripts/measure-launch-leaks.ts [--blocks 4000] [--chunk 500] [--out evidence/mainnet-empirical-benchmark.json]
//
// Zero private keys used, zero transactions sent. Never fabricates data: if all public RPCs block
// eth_getLogs, records the exact RPC errors and exits cleanly with partial/diagnostic output.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, keccak256, toBytes, type Address, type Hex } from "viem";
import { bsc } from "viem/chains";

export const FOUR_MEME_TOKEN_MANAGER2 = "0x5c952063c7fc8610FFDB798152D69F0B9550762b" as Address;
// Active BSC Mainnet Flap Bonding Curve Portal (BCP). Note: the newer Direct Launch Portal (DLP)
// at 0x000042108465206185A077Edc3F3fd2b49060000 had 0 logs in our earlier slice.
export const FLAP_PORTAL_MAINNET = "0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0" as Address;

export const MAINNET_RPCS = [
  "https://bsc-rpc.publicnode.com",
  "https://bsc.drpc.org",
  "https://1rpc.io/bnb",
] as const;

export interface LaunchEventRecord {
  venue: "fourmeme" | "flap";
  token: Address;
  launchBlock: bigint;
  launchTx: Hex;
}

export interface EarlyBuyRecord {
  venue: "fourmeme" | "flap";
  token: Address;
  blockNumber: bigint;
  txHash: Hex;
  buyer: Address;
  quoteWei: bigint;
  tokenWei: bigint;
}

export interface LaunchLeakMetrics {
  venue: "fourmeme" | "flap";
  launchesSampled: number;
  earlyBuyTxs: number;
  uniqueEarlyBuyers: number;
  repeatCrossLaunchSnipers: number;
  avgTop3Concentration: number | null;
  medianPriceSpreadRatio: number | null;
  maxPriceSpreadRatio: number | null;
  perLaunch: Array<{
    token: Address;
    launchBlock: string;
    launchTx: Hex;
    earlyBuyers: number;
    earlyTxs: number;
    top3Share: number | null;
    priceSpreadRatio: number | null;
  }>;
}

/** Pure analyzer computing early-block (launchBlock..launchBlock+5) concentration, repeat snipers, and price spread. */
export function analyzeLaunchLeaks(
  venue: "fourmeme" | "flap",
  launches: LaunchEventRecord[],
  buys: EarlyBuyRecord[],
  windowBlocks = 5n,
): LaunchLeakMetrics {
  const launchesByToken = new Map<string, LaunchEventRecord>();
  for (const l of launches) launchesByToken.set(l.token.toLowerCase(), l);

  const buyerLaunches = new Map<string, Set<string>>();
  const perLaunch: LaunchLeakMetrics["perLaunch"] = [];
  const top3Shares: number[] = [];
  const spreads: number[] = [];
  let totalEarlyTxs = 0;
  const allBuyers = new Set<string>();

  for (const launch of launches) {
    const tKey = launch.token.toLowerCase();
    const inWindow = buys.filter(
      (b) =>
        b.token.toLowerCase() === tKey &&
        b.blockNumber >= launch.launchBlock &&
        b.blockNumber <= launch.launchBlock + windowBlocks,
    );
    totalEarlyTxs += inWindow.length;

    const byBuyer = new Map<string, bigint>();
    const prices: number[] = [];
    for (const b of inWindow) {
      const who = b.buyer.toLowerCase();
      allBuyers.add(who);
      if (!buyerLaunches.has(who)) buyerLaunches.set(who, new Set());
      buyerLaunches.get(who)!.add(tKey);
      byBuyer.set(who, (byBuyer.get(who) ?? 0n) + b.quoteWei);
      if (b.quoteWei > 0n && b.tokenWei > 0n) {
        prices.push(Number(b.quoteWei) / Number(b.tokenWei));
      }
    }

    const totalQuote = [...byBuyer.values()].reduce((acc, v) => acc + v, 0n);
    const sorted = [...byBuyer.values()].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
    const top3Quote = sorted.slice(0, 3).reduce((acc, v) => acc + v, 0n);
    const top3Share = totalQuote > 0n ? Number(top3Quote) / Number(totalQuote) : null;
    if (top3Share !== null) top3Shares.push(top3Share);

    let spread: number | null = null;
    if (prices.length >= 2) {
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      if (minP > 0) {
        spread = maxP / minP;
        spreads.push(spread);
      }
    }

    perLaunch.push({
      token: launch.token,
      launchBlock: launch.launchBlock.toString(),
      launchTx: launch.launchTx,
      earlyBuyers: byBuyer.size,
      earlyTxs: inWindow.length,
      top3Share: top3Share === null ? null : Number(top3Share.toFixed(4)),
      priceSpreadRatio: spread === null ? null : Number(spread.toFixed(4)),
    });
  }

  let repeatCrossLaunchSnipers = 0;
  for (const touched of buyerLaunches.values()) {
    if (touched.size >= 2) repeatCrossLaunchSnipers += 1;
  }

  const sortedSpreads = [...spreads].sort((a, b) => a - b);
  const medianSpread =
    sortedSpreads.length === 0
      ? null
      : sortedSpreads.length % 2 === 1
        ? sortedSpreads[(sortedSpreads.length - 1) / 2]
        : (sortedSpreads[sortedSpreads.length / 2 - 1] + sortedSpreads[sortedSpreads.length / 2]) / 2;

  return {
    venue,
    launchesSampled: launches.length,
    earlyBuyTxs: totalEarlyTxs,
    uniqueEarlyBuyers: allBuyers.size,
    repeatCrossLaunchSnipers,
    avgTop3Concentration: top3Shares.length
      ? Number((top3Shares.reduce((a, b) => a + b, 0) / top3Shares.length).toFixed(4))
      : null,
    medianPriceSpreadRatio: medianSpread === null ? null : Number(medianSpread.toFixed(4)),
    maxPriceSpreadRatio: sortedSpreads.length ? Number(sortedSpreads[sortedSpreads.length - 1].toFixed(4)) : null,
    perLaunch,
  };
}

// Known Four.meme TokenManager2 & Flap BCP event signatures (standard keccak256 topics; unmatched logs are safely skipped).
const FOUR_CREATE_TOPIC = keccak256(toBytes("TokenCreate(address,address,uint256,string,string,uint256,uint256,uint256)"));
const FOUR_PURCHASE_TOPIC = keccak256(toBytes("TokenPurchase(address,address,uint256,uint256,uint256,uint256,uint256,uint256)"));
const FLAP_CREATE_TOPIC = keccak256(toBytes("TokenCreated(uint256,address,uint256,address,string,string,string)"));
const FLAP_BOUGHT_TOPIC = keccak256(toBytes("TokenBought(uint256,address,address,uint256,uint256,uint256,uint256)"));

function parseWordAddress(hexData: Hex, wordIndex: number): Address | null {
  const start = 2 + wordIndex * 64;
  if (hexData.length < start + 64) return null;
  const word = hexData.slice(start, start + 64);
  return `0x${word.slice(24)}` as Address;
}

function parseWordBigInt(hexData: Hex, wordIndex: number): bigint {
  const start = 2 + wordIndex * 64;
  if (hexData.length < start + 64) return 0n;
  return BigInt(`0x${hexData.slice(start, start + 64)}`);
}

async function scanVenueWithFallback(
  venue: "fourmeme" | "flap",
  target: Address,
  totalBlocks: bigint,
  chunkSize: bigint,
) {
  const errors: Array<{ rpc: string; error: string }> = [];
  for (const rpc of MAINNET_RPCS) {
    try {
      const client = createPublicClient({ chain: bsc, transport: http(rpc, { retryCount: 2, timeout: 15_000 }) });
      const latest = await client.getBlockNumber();
      const fromStart = latest > totalBlocks ? latest - totalBlocks : 0n;
      const allLogs: Array<{ blockNumber: bigint; transactionHash: Hex; topics: readonly Hex[]; data: Hex }> = [];
      let chunksSucceeded = 0;
      for (let from = fromStart; from <= latest; from += chunkSize) {
        const to = from + chunkSize - 1n > latest ? latest : from + chunkSize - 1n;
        const logs = await client.getLogs({ address: target, fromBlock: from, toBlock: to });
        for (const l of logs) {
          if (l.blockNumber !== null && l.transactionHash !== null) {
            allLogs.push({ blockNumber: l.blockNumber, transactionHash: l.transactionHash, topics: l.topics, data: l.data });
          }
        }
        chunksSucceeded += 1;
      }

      const launches: LaunchEventRecord[] = [];
      const buys: EarlyBuyRecord[] = [];
      if (venue === "fourmeme") {
        for (const l of allLogs) {
          const t0 = l.topics[0]?.toLowerCase();
          if (t0 === FOUR_CREATE_TOPIC.toLowerCase()) {
            const token = parseWordAddress(l.data, 1);
            if (token) launches.push({ venue, token, launchBlock: l.blockNumber, launchTx: l.transactionHash });
          } else if (t0 === FOUR_PURCHASE_TOPIC.toLowerCase()) {
            const token = parseWordAddress(l.data, 0);
            const buyer = parseWordAddress(l.data, 1);
            const tokenWei = parseWordBigInt(l.data, 3);
            const quoteWei = parseWordBigInt(l.data, 4);
            if (token && buyer) {
              buys.push({ venue, token, blockNumber: l.blockNumber, txHash: l.transactionHash, buyer, quoteWei, tokenWei });
            }
          }
        }
      } else {
        for (const l of allLogs) {
          const t0 = l.topics[0]?.toLowerCase();
          if (t0 === FLAP_CREATE_TOPIC.toLowerCase()) {
            const token = parseWordAddress(l.data, 3);
            if (token) launches.push({ venue, token, launchBlock: l.blockNumber, launchTx: l.transactionHash });
          } else if (t0 === FLAP_BOUGHT_TOPIC.toLowerCase()) {
            const token = parseWordAddress(l.data, 1);
            const buyer = parseWordAddress(l.data, 2);
            const tokenWei = parseWordBigInt(l.data, 3);
            const quoteWei = parseWordBigInt(l.data, 4);
            if (token && buyer) {
              buys.push({ venue, token, blockNumber: l.blockNumber, txHash: l.transactionHash, buyer, quoteWei, tokenWei });
            }
          }
        }
      }

      const fullMetrics = analyzeLaunchLeaks(venue, launches, buys);
      const compactPerLaunch = fullMetrics.perLaunch
        .filter((item) => item.earlyTxs > 0)
        .sort((a, b) => b.earlyTxs - a.earlyTxs)
        .slice(0, 25);

      return {
        status: "ok" as const,
        rpc,
        fromBlock: fromStart.toString(),
        toBlock: latest.toString(),
        chunksSucceeded,
        rawLogsFound: allLogs.length,
        topicBreakdown: allLogs.reduce<Record<string, number>>((acc, l) => {
          const k = l.topics[0] ?? "none";
          acc[k] = (acc[k] ?? 0) + 1;
          return acc;
        }, {}),
        perLaunchSampled: compactPerLaunch.length,
        metrics: {
          ...fullMetrics,
          perLaunch: compactPerLaunch,
        },
        errors,
      };
    } catch (err) {
      errors.push({ rpc, error: err instanceof Error ? err.message.split("\n")[0] : String(err) });
    }
  }
  return {
    status: "rpc_unavailable" as const,
    rpc: null,
    fromBlock: null,
    toBlock: null,
    chunksSucceeded: 0,
    rawLogsFound: 0,
    topicBreakdown: {},
    metrics: analyzeLaunchLeaks(venue, [], []),
    errors,
  };
}

function parseArgs(argv: string[]) {
  let blocks = 1000n;
  let chunk = 500n;
  let out = "evidence/mainnet-empirical-benchmark.json";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--blocks") blocks = BigInt(argv[++i]);
    else if (argv[i] === "--chunk") chunk = BigInt(argv[++i]);
    else if (argv[i] === "--out") out = argv[++i];
  }
  return { blocks, chunk, out };
}

async function main() {
  const { blocks, chunk, out } = parseArgs(process.argv.slice(2));
  console.log(`Scanning BSC Mainnet (last ${blocks} blocks, chunk ${chunk}) — read-only, 0 txs...`);
  const [fourmeme, flap] = await Promise.all([
    scanVenueWithFallback("fourmeme", FOUR_MEME_TOKEN_MANAGER2, blocks, chunk),
    scanVenueWithFallback("flap", FLAP_PORTAL_MAINNET, blocks, chunk),
  ]);
  const report = {
    generatedAt: new Date().toISOString(),
    chainId: 56,
    windowBlocksAfterLaunch: 5,
    scanBlocksRequested: blocks.toString(),
    chunkSize: chunk.toString(),
    cipherRaiseComparison: {
      bidVisibilityBeforeClose: "encrypted (Zama FHE euint64 / euint8)",
      clearingPriceSpreadRatio: 1.0,
      winnerVsLoserClaimObservableDiff: "none (branchless FHE.select, verified HCU/depth/logs in AllSystemsCost.t.sol)",
    },
    venues: {
      fourmeme: { contract: FOUR_MEME_TOKEN_MANAGER2, ...fourmeme },
      flap: { contract: FLAP_PORTAL_MAINNET, ...flap },
    },
  };
  writeFileSync(resolve(out), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Saved benchmark report to ${out}`);
  console.log(`  fourmeme: status=${fourmeme.status}, rpc=${fourmeme.rpc ?? "none"}, rawLogs=${fourmeme.rawLogsFound}, launches=${fourmeme.metrics.launchesSampled}, earlyBuys=${fourmeme.metrics.earlyBuyTxs}`);
  console.log(`  flap: status=${flap.status}, rpc=${flap.rpc ?? "none"}, rawLogs=${flap.rawLogsFound}, launches=${flap.metrics.launchesSampled}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
