// Compares what contributors paid per token with the price their Flap pool opened at, from public chain data only.
//
//   tsx scripts/check-launch-price.ts
//
// For each recorded Flap run it reads the raise and the launch receipt, takes the first reserves the pool reported,
// and checks them against `launchPrice`. Exits 1 if any run differs or cannot be read.
import { createPublicClient, http, isAddressEqual, parseAbi, parseEventLogs, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { proofHashes } from "../src/lib/proof-ledger.ts";
import { DEPLOYMENTS } from "../src/lib/contracts.ts";
import { POOL_UNITS, launchPrice } from "../src/lib/launch-price.ts";
import { formatUnits6 } from "../src/lib/zama.ts";
import { currentRuns } from "../src/lib/current-runs.ts";
import fourteen from "../src/data/flap-run-14.json" with { type: "json" };
import fifteen from "../src/data/flap-run-15.json" with { type: "json" };
import twentyThree from "../src/data/flap-run-23.json" with { type: "json" };

const client = createPublicClient({ chain: bscTestnet, transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-dataseed.bnbchain.org") });
const RAISE = parseAbi([
  "function revealedTotal() view returns (uint64)", "function hardCap() view returns (uint64)",
  "function reservedUnits() view returns (uint64)", "function launchedPool() view returns (address)",
  "function launchedToken() view returns (address)",
]);
const PAIR = parseAbi(["event Sync(uint112 reserve0, uint112 reserve1)", "function token0() view returns (address)"]);
/** Both sides have 18 decimals on chain and 6 in the raise. */
const SCALE = 10n ** 12n;

const hashes = proofHashes(DEPLOYMENTS);
const runs: [number, string, string][] = [
  [14, fourteen.launcher, "run14.launch"], [15, fifteen.launcher, "run15.C.launch"],
  [16, currentRuns.run16.launcher, "run16.launch"], [19, currentRuns.run19.launcher, "run19.launch"],
  [23, twentyThree.launcher, "run23.launch"],
];

const results = await Promise.all(runs.map(async ([run, launcher, key]) => {
  try {
    const read = <N extends "revealedTotal" | "hardCap" | "reservedUnits" | "launchedPool" | "launchedToken">(functionName: N) =>
      client.readContract({ address: launcher as Address, abi: RAISE, functionName });
    const [revealedTotal, hardCap, reservedUnits, pool, token, receipt] = await Promise.all([
      read("revealedTotal"), read("hardCap"), read("reservedUnits"), read("launchedPool"), read("launchedToken"),
      client.getTransactionReceipt({ hash: hashes[key] as Hex }),
    ]);
    const token0 = await client.readContract({ address: pool, abi: PAIR, functionName: "token0" });
    const opening = parseEventLogs({ logs: receipt.logs, abi: PAIR, eventName: "Sync" }).find(log => isAddressEqual(log.address, pool));
    const price = launchPrice({ revealedTotal, hardCap, reservedUnits });
    if (receipt.status !== "success" || !opening || !price) throw new Error("no launch found");
    const { reserve0, reserve1 } = opening.args;
    const [tokens, quote] = isAddressEqual(token0, token) ? [reserve0, reserve1] : [reserve1, reserve0];
    const ok = price.samePrice && tokens === POOL_UNITS * SCALE && quote === price.poolQuote * SCALE;
    console.log(`Run ${run}: ${ok ? "same price" : "DIFFERENT"} · pool opened with ${formatUnits6(quote / SCALE)} quote and ${formatUnits6(tokens / SCALE)} tokens · contributors shared ${formatUnits6(reservedUnits)} tokens for ${formatUnits6(price.poolQuote)}`);
    if (!ok) console.log(`  raw pool reserves: ${tokens} tokens, ${quote} quote, expected quote ${price.poolQuote * SCALE}`);
    return ok;
  } catch (error) {
    console.error(`Run ${run}: could not be read (${error instanceof Error ? error.message.split("\n")[0] : "error"})`);
    return false;
  }
}));
process.exit(results.every(Boolean) ? 0 : 1);
