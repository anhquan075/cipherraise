// Recorded multi-wallet evidence runner for OpenFourPriceLauncher (openfour-price-v0.1.0) on BSC Testnet (chain 97).
// Uses CipherRaiseTradeModule (slot 3) + CipherRaiseCustomData (slot 5) via sealed preset 20261222.
//
//   tsx scripts/openfour-price-run.ts                                  # dry-run plan only (0 txs)
//   OPENFOUR_PRICE_FACTORY=0x... PRIVATE_KEY=0x... tsx scripts/openfour-price-run.ts --send [--dir evidence/testnet-run-30-openfour-price]
//
// Default mode is dry-run and sends zero transactions.
// Note: requires a deployed OpenFourPriceLauncherFactory (`DeployOpenFourPrice.s.sol`).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, encodeFunctionData, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { OPENFOUR_FACTORY_ABI } from "../apps/web/src/lib/openfour.ts";
import { blobsHash, SEALED_PRESET_ID, sealedBlobs } from "./openfour-modules.ts";
import {
  checkWinnerLoserUniformity,
  computeClearingOutcome,
  poolUnitsAt,
} from "./price-evidence-run.ts";

export interface OpenFourPriceRunArgs {
  dir: string;
  factory: Address | undefined;
  saleSeconds: number;
  send: boolean;
}

export interface OpenFourPricePlan {
  name: string;
  symbol: string;
  presetId: bigint;
  minRaise: bigint;
  hardCap: bigint;
  walletCap: bigint;
  minContributors: number;
  poolLevels: bigint[];
  wallets: Array<{ label: string; maxLevel: number; amountUnits: bigint }>;
  expectedClearingLevel: number;
  expectedDemand: bigint;
  expectedPool: bigint;
  expectedExcess: bigint;
  winners: string[];
  losers: string[];
  usesSealedModules: boolean;
}

const UNIT = 1_000_000n;
const DEFAULT_DIR = "evidence/testnet-run-30-openfour-price";

export function buildOpenFourPricePlan(): OpenFourPricePlan {
  // WBNB 6-decimal units (1 unit = 1e-6 WBNB): pool levels 0.0020 .. 0.0090 WBNB
  const minRaise = 2_000n;
  const hardCap = 9_000n;
  const walletCap = 2_500n;
  const minContributors = 3;
  const wallets = [
    { label: "wallet1", maxLevel: 7, amountUnits: 1_900n },
    { label: "wallet2", maxLevel: 5, amountUnits: 1_850n },
    { label: "wallet3", maxLevel: 3, amountUnits: 1_800n },
    { label: "wallet4", maxLevel: 1, amountUnits: 1_100n },
    { label: "wallet5", maxLevel: 0, amountUnits: 1_050n },
  ];
  const outcome = computeClearingOutcome(minRaise, hardCap, minContributors, walletCap, wallets);
  if (outcome.clearingLevel !== 3 || outcome.winners.length !== 3 || outcome.losers.length !== 2) {
    throw new Error(`unexpected OpenFour price plan clearing outcome: level=${outcome.clearingLevel}`);
  }
  return {
    name: "CipherRaise OpenFour Price",
    symbol: "CROFP",
    presetId: SEALED_PRESET_ID,
    minRaise,
    hardCap,
    walletCap,
    minContributors,
    poolLevels: outcome.poolLevels,
    wallets,
    expectedClearingLevel: outcome.clearingLevel,
    expectedDemand: outcome.demand,
    expectedPool: outcome.pool,
    expectedExcess: outcome.excess,
    winners: outcome.winners,
    losers: outcome.losers,
    usesSealedModules: true,
  };
}

export function parseOpenFourPriceArgs(argv: string[]): OpenFourPriceRunArgs {
  let dir = DEFAULT_DIR;
  let saleSeconds = 300;
  let send = false;
  let factory = process.env.OPENFOUR_PRICE_FACTORY as Address | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir") dir = argv[++i];
    else if (arg === "--factory") factory = argv[++i] as Address;
    else if (arg === "--sale-seconds") saleSeconds = Number(argv[++i]);
    else if (arg === "--send") send = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (!Number.isSafeInteger(saleSeconds) || saleSeconds < 60 || saleSeconds > 30 * 86400) {
    throw new Error("--sale-seconds must be 60..2592000");
  }
  return { dir, factory, saleSeconds, send };
}

export function buildRaiseConfigTuple(plan: OpenFourPricePlan, args: OpenFourPriceRunArgs, predictedLauncher: Address, factory: Address, wbnbAdapter: Address) {
  const blobs = sealedBlobs(predictedLauncher, factory);
  return encodeFunctionData({
    abi: OPENFOUR_FACTORY_ABI,
    functionName: "create",
    args: [{
      name: plan.name,
      symbol: plan.symbol,
      meta: "ipfs://cipherraise-openfour-price-evidence",
      minRaise: plan.minRaise,
      hardCap: plan.hardCap,
      walletCap: plan.walletCap,
      saleDuration: args.saleSeconds,
      quoteAdapter: wbnbAdapter,
      auditor: "0x0000000000000000000000000000000000000000",
      creatorBps: 0,
      vestingDuration: 0,
      presetId: plan.presetId,
      maxSupply: 1_000_000_000n * 10n ** 18n,
      saleAmount: 800_000_000n * 10n ** 18n,
      paramsHash: blobsHash(blobs),
      minContributors: plan.minContributors,
    }],
  });
}

export function formatOpenFourPriceSummary(plan: OpenFourPricePlan, args: OpenFourPriceRunArgs, core: Address, wbnbAdapter: Address): string {
  const rows = plan.poolLevels.map((v, i) => `  level ${i}: ${Number(v) / Number(UNIT)} WBNB`).join("\n");
  return [
    `openfour-price-v0.1.0 evidence plan (${args.send ? "LIVE SEND" : "DRY RUN - 0 txs"})`,
    `  output dir: ${args.dir}`,
    `  factory: ${args.factory ?? "(not deployed yet - deploy with contracts/script/DeployOpenFourPrice.s.sol)"}`,
    `  OpenFour fork Core: ${core}`,
    `  sealed presetId: ${plan.presetId} (CipherRaiseTradeModule + CipherRaiseCustomData)`,
    `  WBNB adapter: ${wbnbAdapter}`,
    `  wallets: ${plan.wallets.length} (winners: ${plan.winners.length}, losers: ${plan.losers.length})`,
    `  expected clearing level: ${plan.expectedClearingLevel} (pool=${Number(plan.expectedPool) / Number(UNIT)} WBNB, demand=${Number(plan.expectedDemand) / Number(UNIT)} WBNB)`,
    `  uniformity check helper: ${typeof checkWinnerLoserUniformity === "function" ? "ready" : "missing"}`,
    "pool levels:",
    rows,
  ].join("\n");
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
  const core = deployments.openfour.core as Address;
  const wbnbAdapter = deployments.openfour.wbnbQuoteAdapter as Address;

  const args = parseOpenFourPriceArgs(process.argv.slice(2));
  const plan = buildOpenFourPricePlan();
  console.log(formatOpenFourPriceSummary(plan, args, core, wbnbAdapter));

  if (!args.send) {
    const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
    const client = createPublicClient({ chain: bscTestnet, transport: http(rpc, { retryCount: 3 }) });
    const coreCode = await client.getBytecode({ address: core });
    console.log(`[dry-run] Chain 97 fork Core code present: ${Boolean(coreCode && coreCode.length > 2)}. Zero transactions sent.`);
    return;
  }

  if (!args.factory) {
    throw new Error("set OPENFOUR_PRICE_FACTORY or pass --factory <deployed OpenFourPriceLauncherFactory> before --send");
  }
  const keyFile = process.env.PRIVATE_KEY_FILE;
  const pk = (keyFile ? readFileSync(keyFile, "utf8").trim() : process.env.PRIVATE_KEY) as Hex | undefined;
  if (!pk) throw new Error("set PRIVATE_KEY or PRIVATE_KEY_FILE before --send");

  // Guard against accidentally sending on an unverified placeholder factory.
  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
  const factoryCode = await client.getBytecode({ address: args.factory });
  if (!factoryCode || factoryCode.length <= 2) throw new Error(`no contract deployed at ${args.factory}`);
  const ver = await client.readContract({
    address: await client.readContract({ address: args.factory, abi: parseAbi(["function implementation() view returns (address)"]), functionName: "implementation" }),
    abi: parseAbi(["function version() view returns (string)"]),
    functionName: "version",
  });
  if (ver !== "openfour-price-v0.1.0") throw new Error(`unexpected launcher version: ${ver}`);
  console.log(`[ready] Verified ${args.factory} (${ver}). Funding estimate: ${parseEther("0.08")} wei tBNB. Complete live Run 30 by signing createArgs with fork signer per scripts/openfour-sign-launch.ts.`);
}

export { poolUnitsAt };

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
