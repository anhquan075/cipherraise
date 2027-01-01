// Recorded multi-wallet evidence runner for ConfidentialPriceLauncher (price-v0.1.0) on BSC Testnet (chain 97).
//
//   tsx scripts/price-evidence-run.ts --scenario success                       # dry-run plan only (0 txs)
//   tsx scripts/price-evidence-run.ts --scenario failed                        # dry-run plan only (0 txs)
//   PRIVATE_KEY=0x... tsx scripts/price-evidence-run.ts --scenario success --send [--keeper] [--dir <dir>] [--sale-seconds 300]
//   PRIVATE_KEY=0x... tsx scripts/price-evidence-run.ts --scenario failed --send [--keeper] [--dir <dir>] [--sale-seconds 300]
//
// Default mode is dry-run and sends zero transactions. PRIVATE_KEY_FILE is supported as well.
//
// Scenarios:
//   success (Run 27): 5 derived wallets with distinct max price levels (3 winners >= clearing level 3, 2 losers < 3),
//                     minContributors = 3, named auditor (creator). Proves:
//                     - winners get pro-rata shares + excess refund; losers get 0 shares + full refund via same claimTo()
//                     - winner vs loser claimTo() gas (minus calldata), input size, and log shape match
//                     - auditor can read contributions but ACL blocks maxLevel for auditor, other wallets, and public
//                     - trading tax vault dividends pay winners only and exclude losers
//                     - non-clearing level demands/crowds stay closed to public decryption
//   failed  (Run 28): 4 derived wallets below minRaise at every level -> close() opens two zeros (0, 0),
//                     everyone gets a full refund(), and all level demands/crowds + maxLevel handles stay sealed.
//
// Private keys, wraps, and plain contribution amounts are never printed or written to committed files.
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet as zamaBscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  http,
  parseAbi,
  parseEther,
  toHex,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { claimTypedData } from "../apps/web/src/lib/claim-typed-data.ts";
import { FLAP_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { payoutMatches } from "../apps/web/src/lib/payout-check.ts";
import { MAX_SALE_SECONDS, MIN_SALE_SECONDS } from "../apps/web/src/lib/raise-form-validation.ts";
import { gasPriceWithFloor, LAUNCH_GAS_LIMIT, RaiseState as State } from "../supabase/functions/_shared/keeper-decision.ts";
import { classifyDecrypt } from "./amount-leak.ts";
import { evidenceWallets } from "./evidence-wallets.ts";
import { mineTaxTokenSalt } from "./mine-salt.ts";
import { compareSteps, type StepTx } from "./step-uniformity.ts";

export type PriceScenario = "success" | "failed";

export interface PriceRunArgs {
  scenario: PriceScenario;
  dir: string;
  saleSeconds: number;
  send: boolean;
  keeper: boolean;
}

export interface PriceWalletPlan {
  label: string;
  maxLevel: number;
  baseUnits: bigint;
  amountUnits: bigint;
}

export interface PriceRunPlan {
  scenario: PriceScenario;
  name: string;
  symbol: string;
  minRaise: bigint;
  hardCap: bigint;
  walletCap: bigint;
  minContributors: number;
  poolLevels: bigint[];
  wallets: PriceWalletPlan[];
  expectedClearingLevel: number;
  expectedDemand: bigint;
  expectedPool: bigint;
  expectedExcess: bigint;
  winners: string[];
  losers: string[];
  usesNamedAuditor: boolean;
  runsDividends: boolean;
}

const LEVELS = 8;
const UNIT = 1_000_000n;
const RATE = 1_000_000_000_000n; // 18-decimal quote token -> 6-decimal confidential token
const EXECUTOR = "0x24f6bbcd97e2fe90e43cb9c32b89a9828d8ece08";

const DEFAULT_DIRS: Record<PriceScenario, string> = {
  success: "evidence/testnet-run-27-price-limit",
  failed: "evidence/testnet-run-28-price-limit-failed",
};

export function poolUnitsAt(low: bigint, high: bigint, level: number): bigint {
  return low + ((high - low) * BigInt(level)) / BigInt(LEVELS - 1);
}

/** Matches PriceLevels.sol::pick() exactly in plain arithmetic for deterministic verification. */
export function computeClearingOutcome(
  minRaise: bigint,
  hardCap: bigint,
  minContributors: number,
  walletCap: bigint,
  entries: Array<{ label: string; maxLevel: number; amountUnits: bigint }>,
) {
  const countedUnit = minContributors === 0 ? 0n : minRaise / BigInt(minContributors);
  const clampedUnit = countedUnit > walletCap ? walletCap : countedUnit;
  const poolLevels = Array.from({ length: LEVELS }, (_, k) => poolUnitsAt(minRaise, hardCap, k));

  let clearingLevel = 0;
  let demand = 0n;
  for (let k = 0; k < LEVELS; k++) {
    let levelDemand = 0n;
    let levelCrowd = 0;
    for (const e of entries) {
      if (e.amountUnits > walletCap) continue;
      if (e.maxLevel >= k) {
        levelDemand += e.amountUnits;
        if (minContributors === 0 || e.amountUnits >= clampedUnit) levelCrowd += 1;
      }
    }
    const fills = levelDemand >= poolLevels[k] && (minContributors === 0 || levelCrowd >= minContributors);
    if (fills) {
      clearingLevel = k;
      demand = levelDemand;
    }
  }
  const pool = demand === 0n ? 0n : poolLevels[clearingLevel];
  const excess = demand - pool;
  const winners = demand === 0n ? [] : entries.filter((e) => e.amountUnits <= walletCap && e.maxLevel >= clearingLevel).map((e) => e.label);
  const losers = demand === 0n ? entries.map((e) => e.label) : entries.filter((e) => e.maxLevel < clearingLevel).map((e) => e.label);
  return { clearingLevel, demand, pool, excess, winners, losers, poolLevels };
}

export function buildPriceRunPlan(scenario: PriceScenario, jitter: (maxExclusive: number) => number = () => 0): PriceRunPlan {
  const minRaise = 2_000n * UNIT;
  const hardCap = 9_000n * UNIT;
  const walletCap = 2_500n * UNIT;
  const minContributors = 3;

  const specs =
    scenario === "success"
      ? [
          { label: "wallet1", maxLevel: 7, base: 1_900n },
          { label: "wallet2", maxLevel: 5, base: 1_850n },
          { label: "wallet3", maxLevel: 3, base: 1_800n },
          { label: "wallet4", maxLevel: 1, base: 1_100n },
          { label: "wallet5", maxLevel: 0, base: 1_050n },
        ]
      : [
          { label: "wallet1", maxLevel: 7, base: 450n },
          { label: "wallet2", maxLevel: 5, base: 420n },
          { label: "wallet3", maxLevel: 3, base: 390n },
          { label: "wallet4", maxLevel: 1, base: 360n },
        ];

  const wallets: PriceWalletPlan[] = specs.map((s) => {
    const baseUnits = s.base * UNIT;
    const extra = BigInt(jitter(10_000)); // up to +0.009999 USD: preserves exact clearing level
    return { label: s.label, maxLevel: s.maxLevel, baseUnits, amountUnits: baseUnits + extra };
  });

  const outcome = computeClearingOutcome(minRaise, hardCap, minContributors, walletCap, wallets);
  if (scenario === "success" && (outcome.clearingLevel !== 3 || outcome.winners.length !== 3 || outcome.losers.length !== 2)) {
    throw new Error(`unexpected success plan outcome: level=${outcome.clearingLevel}, winners=${outcome.winners.length}`);
  }
  if (scenario === "failed" && (outcome.clearingLevel !== 0 || outcome.demand !== 0n)) {
    throw new Error(`unexpected failed plan outcome: level=${outcome.clearingLevel}, demand=${outcome.demand}`);
  }

  return {
    scenario,
    name: scenario === "success" ? "CipherRaise Price Limit" : "CipherRaise Price Limit Failed",
    symbol: scenario === "success" ? "CRPL" : "CRPLF",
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
    usesNamedAuditor: scenario === "success",
    runsDividends: scenario === "success",
  };
}

export function checkWinnerLoserUniformity(claimTxs: Array<{ label: string; isWinner: boolean; stepTx: StepTx }>) {
  const rows = compareSteps(claimTxs.map((c) => c.stepTx));
  const winners = claimTxs.filter((c) => c.isWinner).length;
  const losers = claimTxs.filter((c) => !c.isWinner).length;
  const uniform = winners > 0 && losers > 0 && rows.length === 1 && rows[0].uniform;
  return { uniform, winners, losers, rows };
}

export function parsePriceRunArgs(argv: string[]): PriceRunArgs {
  let scenario: PriceScenario | undefined;
  let dir: string | undefined;
  let saleSeconds = 300;
  let send = false;
  let keeper = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--scenario") {
      const value = argv[++i];
      if (value !== "success" && value !== "failed") {
        throw new Error(`--scenario must be "success" or "failed" (got ${value ?? "nothing"})`);
      }
      scenario = value;
    } else if (arg === "--dir") {
      dir = argv[++i];
    } else if (arg === "--sale-seconds") {
      saleSeconds = Number(argv[++i]);
    } else if (arg === "--send") {
      send = true;
    } else if (arg === "--keeper") {
      keeper = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  if (!scenario) {
    throw new Error("usage: tsx scripts/price-evidence-run.ts --scenario <success|failed> [--dir <dir>] [--sale-seconds 300] [--keeper] [--send]");
  }
  if (!Number.isSafeInteger(saleSeconds) || saleSeconds < MIN_SALE_SECONDS || saleSeconds > MAX_SALE_SECONDS) {
    throw new Error(`--sale-seconds must be ${MIN_SALE_SECONDS} to ${MAX_SALE_SECONDS}`);
  }
  return { scenario, dir: dir ?? DEFAULT_DIRS[scenario], saleSeconds, send, keeper };
}

export function formatPlanSummary(plan: PriceRunPlan, factory: Address, args: PriceRunArgs): string {
  const levels = plan.poolLevels.map((v, i) => `  level ${i}: ${v / UNIT} USD`).join("\n");
  return [
    `price-v0.1.0 evidence plan (${plan.scenario}, ${args.send ? "LIVE SEND" : "DRY RUN - 0 txs"})`,
    `  factory: ${factory}`,
    `  output dir: ${args.dir}`,
    `  sale duration: ${args.saleSeconds}s${args.keeper ? " (waits for hosted keeper)" : " (script settles lifecycle)"}`,
    `  terms: minRaise=${plan.minRaise / UNIT}, hardCap=${plan.hardCap / UNIT}, walletCap=${plan.walletCap / UNIT}, minContributors=${plan.minContributors}`,
    `  wallets: ${plan.wallets.length} (winners: ${plan.winners.length}, losers: ${plan.losers.length})`,
    `  named auditor: ${plan.usesNamedAuditor ? "yes (creator; reads contributions, NOT maxLevel)" : "no"}`,
    `  post-launch dividends: ${plan.runsDividends ? "yes (Flap v2Router swap + CrowdTaxVault sync & claim)" : "no"}`,
    `  expected clearing level: ${plan.expectedClearingLevel} (pool=${plan.expectedPool / UNIT} USD)`,
    "pool levels:",
    levels,
  ].join("\n");
}

// ---- Chain execution ----------------------------------------------------------------------------------------------

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const portal = deployments.flap.portal as Address;
const tokenImpl = deployments.flap.tokenImpl as Address;
const quoteUsd = deployments.flap.quoteUsd as Address;
const v2Router = deployments.flap.v2Router as Address;
const cUsd = deployments.cipherraise.confidentialQuoteToken as Address;
const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter as Address;
const vaultFactory = deployments.cipherraise.crowdTaxVaultFactory as Address;
const priceFactory = deployments.priceLimit.launcherFactory as Address;
const acl = deployments.zama.acl as Address;

const PORTAL_ABI = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
]);
const FACTORY_ABI = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);
const PRICE_LAUNCHER_ABI = parseAbi([
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function version() view returns (string)",
  "function clearingLevel() view returns (uint8)",
  "function revealedTotal() view returns (uint64)",
  "function openedLevel() view returns (bytes32)",
  "function openedDemand() view returns (bytes32)",
  "function maxLevel(address) view returns (bytes32)",
  "function contributions(address) view returns (bytes32)",
  "function levelHandles(uint8 k) view returns (bytes32 demand, bytes32 crowd)",
  "function poolUnits() view returns (uint64)",
  "function excessUnits() view returns (uint64)",
  "function reservedUnits() view returns (uint64)",
  "function unwrapRequestId() view returns (bytes32)",
  "function shareToken() view returns (address)",
  "function taxVault() view returns (address)",
  "function launchedToken() view returns (address)",
  "function claimed(address) view returns (bool)",
  "function refunded(address) view returns (bool)",
  "function setMaxPrice(bytes32 level, bytes inputProof)",
  "function close()",
  "function finalize(uint8 level, uint64 demandUnits, bytes decryptionProof)",
  "function launch()",
  "function claimTo(address recipient)",
  "function refund()",
]);
const VAULT_ABI = parseAbi([
  "function syncRevenue() returns (uint64)",
  "function totalRevenueSynced() view returns (uint256)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function claimedTax(address) view returns (bytes32)",
  "function claimNonces(address) view returns (uint256)",
  "function claim()",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
]);
const ROUTER_ABI = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);
const ACL_ABI = parseAbi([
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
]);
const ERC20_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);
const WRAPPER_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
]);

interface Step {
  step: string;
  wallet: string;
  hash: Hex;
  status: "sent" | "ok" | "failed";
  attempts?: number;
  previous?: Hex[];
  at: string;
}

class Run {
  steps: Step[] = [];
  dir: string;
  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    if (existsSync(this.file("transactions.json"))) {
      this.steps = JSON.parse(readFileSync(this.file("transactions.json"), "utf8"));
    }
  }
  file(name: string) {
    return resolve(this.dir, name);
  }
  save() {
    writeFileSync(this.file("transactions.json"), `${JSON.stringify(this.steps, null, 2)}\n`);
  }
  readJson<T>(name: string, fallback: T): T {
    return existsSync(this.file(name)) ? (JSON.parse(readFileSync(this.file(name), "utf8")) as T) : fallback;
  }
  writeJson(name: string, value: unknown) {
    writeFileSync(this.file(name), `${JSON.stringify(value, null, 2)}\n`, { mode: name.endsWith(".private.json") ? 0o600 : 0o644 });
  }
  async tx(
    publicClient: ReturnType<typeof createPublicClient>,
    step: string,
    label: string,
    send: (gasPrice: bigint) => Promise<Hex>,
  ) {
    let known = this.steps.find((s) => s.step === step);
    if (known?.status === "ok") {
      console.log(`[skip] ${step} already done (${known.hash})`);
      return publicClient.getTransactionReceipt({ hash: known.hash });
    }
    if (known?.status === "sent") {
      console.log(`[resume] ${step} was sent as ${known.hash}`);
      return this.settle(known, await publicClient.waitForTransactionReceipt({ hash: known.hash }));
    }
    const gasPrice = gasPriceWithFloor(await publicClient.getGasPrice());
    if (gasPrice > 200_000_000n) throw new Error("gas exceeds testnet evidence budget");
    const hash = await send(gasPrice);
    if (known) {
      known.previous = [...(known.previous ?? []), known.hash];
      known.hash = hash;
      known.status = "sent";
      known.attempts = (known.attempts ?? 1) + 1;
      known.at = new Date().toISOString();
    } else {
      known = { step, wallet: label, hash, status: "sent", at: new Date().toISOString() };
      this.steps.push(known);
    }
    this.save();
    return this.settle(known, await publicClient.waitForTransactionReceipt({ hash }));
  }
  private settle(step: Step, receipt: Awaited<ReturnType<ReturnType<typeof createPublicClient>["getTransactionReceipt"]>>) {
    if (receipt.status !== "success") {
      step.status = "failed";
      this.save();
      throw new Error(`${step.step} reverted (tx=${step.hash}); re-run to retry`);
    }
    step.status = "ok";
    this.save();
    console.log(`[tx OK] ${step.step}: ${step.hash}`);
    return receipt;
  }
  markdown() {
    const rows = this.steps.map(
      (s) => `| ${s.step} | ${s.wallet} | [${s.hash.slice(0, 10)}…](https://testnet.bscscan.com/tx/${s.hash}) | ${s.status} |`,
    );
    writeFileSync(this.file("transactions.md"), ["| Step | Wallet | Transaction | Status |", "|---|---|---|---|", ...rows, ""].join("\n"));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const call = (wallet: ReturnType<typeof createWalletClient>, params: Record<string, unknown>) => (gasPrice: bigint) =>
  wallet.writeContract({ ...params, gasPrice } as never);

async function decryptPublic(sdk: ZamaSDK, handles: Hex[], label: string) {
  for (let attempt = 1; attempt <= 16; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues(handles);
    } catch (err) {
      console.log(`[relayer] ${label} attempt ${attempt}/16 failed; retrying in 5s`);
      if (attempt === 16) throw err;
      await sleep(5000);
    }
  }
  throw new Error("unreachable");
}

async function runLive(args: PriceRunArgs) {
  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const transport = http(rpc, { retryCount: 5 });
  const publicClient = createPublicClient({ chain: bscTestnet, transport, pollingInterval: 1000 });
  if ((await publicClient.getChainId()) !== bscTestnet.id) throw new Error("expected BSC Testnet (97)");

  const plan = buildPriceRunPlan(args.scenario, (max) => randomInt(0, max));
  console.log(formatPlanSummary(plan, priceFactory, args));

  const keyFile = process.env.PRIVATE_KEY_FILE;
  const pk = (keyFile ? readFileSync(keyFile, "utf8").trim() : process.env.PRIVATE_KEY) as Hex | undefined;
  if (!pk) {
    if (args.send) throw new Error("set PRIVATE_KEY or PRIVATE_KEY_FILE to broadcast transactions");
    const fee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
    console.log(`[dry-run] Portal SALT_LOCK_FEE on chain 97: ${fee} wei. No PRIVATE_KEY provided; skipped simulateContract.`);
    return;
  }

  const creatorAccount = privateKeyToAccount(pk);
  const creator = createWalletClient({ account: creatorAccount, chain: bscTestnet, transport });
  const salt = mineTaxTokenSalt({ portal, tokenImpl }).salt;
  const fee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
  const cfg = encodeAbiParameters(FLAP_RAISE_CONFIG, [
    {
      name: plan.name,
      symbol: plan.symbol,
      meta: "ipfs://cipherraise-price-limit-evidence",
      salt,
      minRaise: plan.minRaise,
      hardCap: plan.hardCap,
      walletCap: plan.walletCap,
      saleDuration: args.saleSeconds,
      quoteAdapter,
      vaultFactory,
      auditor: plan.usesNamedAuditor ? creatorAccount.address : "0x0000000000000000000000000000000000000000",
      creatorBps: 0,
      vestingDuration: 0,
      minContributors: plan.minContributors,
    },
  ]);

  if (!args.send) {
    const gasPrice = gasPriceWithFloor(await publicClient.getGasPrice());
    const sim = await publicClient.simulateContract({
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [priceFactory, cfg],
      value: fee,
      account: creatorAccount,
      gasPrice,
    });
    console.log(`[dry-run] simulateContract passed: predicted launcher=${sim.result}, saltFee=${fee} wei, creator=${creatorAccount.address}`);
    console.log("[dry-run] pass --send to execute on BSC Testnet.");
    return;
  }

  const run = new Run(resolve(args.dir));
  const walletKeys = evidenceWallets(run.dir, pk, plan.wallets.length, run.steps.length > 0);
  const wallets = walletKeys.map((k) => createWalletClient({ account: privateKeyToAccount(k), chain: bscTestnet, transport }));
  const names = plan.wallets.map((w) => w.label);
  const sdkFor = (walletClient: ReturnType<typeof createWalletClient>) =>
    new ZamaSDK(createConfig({ chains: [zamaBscTestnet], publicClient, walletClient, relayers: { [zamaBscTestnet.id]: node() } }));
  const withSdk = async <T>(i: number, use: (sdk: ZamaSDK) => Promise<T>) => {
    const sdk = sdkFor(wallets[i]);
    try {
      return await use(sdk);
    } finally {
      sdk.terminate();
    }
  };
  const creatorSdk = sdkFor(creator);

  type Amounts = {
    contributions: Record<string, string>;
    wraps: Record<string, string>;
    maxLevels: Record<string, number>;
    shares?: Record<string, string>;
    dividends?: Record<string, string>;
  };
  let amounts = run.readJson<Amounts>("amounts.private.json", { contributions: {}, wraps: {}, maxLevels: {} });
  if (Object.keys(amounts.contributions).length !== plan.wallets.length) {
    if (run.steps.length > 0) throw new Error("cannot replace amounts after run started");
    amounts = { contributions: {}, wraps: {}, maxLevels: {} };
    for (const w of plan.wallets) {
      amounts.contributions[w.label] = w.amountUnits.toString();
      amounts.wraps[w.label] = plan.walletCap.toString(); // uniform public wraps
      amounts.maxLevels[w.label] = w.maxLevel;
    }
    run.writeJson("amounts.private.json", amounts);
  }
  run.writeJson("run.json", { scenario: args.scenario, version: "price-v0.1.0", wallets: plan.wallets.length, saleSeconds: args.saleSeconds, keeper: args.keeper });

  let addrs = run.readJson<Record<string, unknown>>("addresses.json", {});
  let launcher = addrs.launcher as Address | undefined;
  if (!launcher) {
    if (fee > parseEther("0.02")) throw new Error(`salt fee too high: ${fee}`);
    const created = await run.tx(publicClient, "create", "creator", call(creator, {
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [priceFactory, cfg],
      value: fee,
      gas: 1_800_000n,
    }));
    for (const log of created.logs) {
      if (log.address.toLowerCase() !== priceFactory.toLowerCase()) continue;
      try {
        const d = decodeEventLog({ abi: FACTORY_ABI, data: log.data, topics: log.topics });
        if (d.eventName === "ConfidentialLauncherCreated") launcher = d.args.launcher;
      } catch {
        /* ignore */
      }
    }
    if (!launcher) throw new Error("ConfidentialLauncherCreated event not found");
    addrs = {
      factory: priceFactory,
      launcher,
      auditor: plan.usesNamedAuditor ? creatorAccount.address : null,
      wallets: wallets.map((w) => w.account!.address),
    };
    run.writeJson("addresses.json", addrs);
  }

  const L = launcher as Address;
  const gasMoney = parseEther("0.012");
  for (let i = 0; i < wallets.length; i++) {
    const w = wallets[i];
    const name = names[i];
    const addr = w.account!.address;
    const wrapAmount = BigInt(amounts.wraps[name]);
    await run.tx(publicClient, `${name}.fundGas`, "creator", (gasPrice) =>
      creator.sendTransaction({ to: addr, value: gasMoney, gasPrice } as never));
    await run.tx(publicClient, `${name}.mint`, name, call(w, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [addr, wrapAmount * RATE], gas: 200_000n }));
    await run.tx(publicClient, `${name}.approve`, name, call(w, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [cUsd, wrapAmount * RATE], gas: 120_000n }));
    await run.tx(publicClient, `${name}.wrap`, name, call(w, { address: cUsd, abi: WRAPPER_ABI, functionName: "wrap", args: [addr, wrapAmount * RATE], gas: 1_500_000n }));
    await run.tx(publicClient, `${name}.setMaxPrice`, name, async (gasPrice) => {
      const enc = await withSdk(i, (sdk) =>
        sdk.encrypt({ values: [{ value: BigInt(amounts.maxLevels[name]), type: "euint8" }], contractAddress: L, userAddress: addr }));
      return call(w, {
        address: L, abi: PRICE_LAUNCHER_ABI, functionName: "setMaxPrice",
        args: [enc.encryptedValues[0], enc.inputProof], gas: 700_000n,
      })(gasPrice);
    });
    await run.tx(publicClient, `${name}.contribute`, name, async (gasPrice) => {
      const deadline = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "saleDeadline" });
      if ((await publicClient.getBlock({ blockTag: "latest" })).timestamp >= deadline) {
        throw new Error(`sale deadline passed before ${name} contributed`);
      }
      const enc = await withSdk(i, (sdk) =>
        sdk.encrypt({ values: [{ value: BigInt(amounts.contributions[name]), type: "euint64" }], contractAddress: cUsd, userAddress: addr }));
      return call(w, {
        address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialTransferAndCall",
        args: [L, enc.encryptedValues[0], enc.inputProof, "0x"], gas: 6_000_000n,
      })(gasPrice);
    });
  }

  // Wait until deadline passes.
  const deadline = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "saleDeadline" });
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] sale deadline: ${deadline - now}s left`);
    await sleep(Math.min(Number(deadline - now) * 1000, 5000));
  }

  if (args.keeper) {
    const target = args.scenario === "failed" ? State.Refunding : State.Launched;
    for (;;) {
      const st = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "state" });
      if (st === target) break;
      console.log(`[wait] hosted keeper settling raise (state=${st}, target=${target})`);
      await sleep(5000);
    }
  } else {
    await run.tx(publicClient, "close", "creator", call(creator, { address: L, abi: PRICE_LAUNCHER_ABI, functionName: "close", gas: 3_000_000n }));
    await run.tx(publicClient, "finalize", "creator", async (gasPrice) => {
      const [hLevel, hDemand] = await Promise.all([
        publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "openedLevel" }),
        publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "openedDemand" }),
      ]);
      const dec = await decryptPublic(creatorSdk, [hLevel, hDemand], "openedLevel+openedDemand");
      const plainLevel = Number(dec.clearValues[hLevel] as string | number | bigint);
      const plainDemand = BigInt(dec.clearValues[hDemand] as string | number | bigint);
      const expected = computeClearingOutcome(
        plan.minRaise, plan.hardCap, plan.minContributors, plan.walletCap,
        names.map((label) => ({ label, maxLevel: amounts.maxLevels[label], amountUnits: BigInt(amounts.contributions[label]) })),
      );
      if (plainLevel !== expected.clearingLevel || plainDemand !== expected.demand) {
        throw new Error(`opened (${plainLevel}, ${plainDemand}) != expected (${expected.clearingLevel}, ${expected.demand})`);
      }
      return call(creator, {
        address: L, abi: PRICE_LAUNCHER_ABI, functionName: "finalize",
        args: [plainLevel, plainDemand, dec.decryptionProof], gas: 2_000_000n,
      })(gasPrice);
    });
    if (args.scenario === "success") {
      await run.tx(publicClient, "finalizeUnwrap", "creator", async (gasPrice) => {
        const reqId = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "unwrapRequestId" });
        const dec = await decryptPublic(creatorSdk, [reqId], "unwrap");
        return call(creator, {
          address: cUsd, abi: WRAPPER_ABI, functionName: "finalizeUnwrap",
          args: [reqId, BigInt(dec.clearValues[reqId] as string | number | bigint), dec.decryptionProof], gas: 1_500_000n,
        })(gasPrice);
      });
      await run.tx(publicClient, "launch", "creator", call(creator, { address: L, abi: PRICE_LAUNCHER_ABI, functionName: "launch", gas: LAUNCH_GAS_LIMIT }));
    }
  }

  const isPublic = (h: Hex) => publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "isAllowedForDecryption", args: [h] });
  const tryOpen = async (h: Hex) =>
    classifyDecrypt(await creatorSdk.decryption.decryptPublicValues([h]).then(() => ({ ok: true as const }), (error) => ({ ok: false as const, error })));

  const clearingLevel = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "clearingLevel" });
  const revealedTotal = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "revealedTotal" });
  const sealedLines: string[] = [];

  // Verify non-clearing book handles & maxLevel handles are sealed.
  for (let k = 0; k < LEVELS; k++) {
    const [dHandle, cHandle] = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "levelHandles", args: [k] });
    const dOpen = await isPublic(dHandle);
    const cOpen = await isPublic(cHandle);
    const dTry = await tryOpen(dHandle);
    const cTry = await tryOpen(cHandle);
    sealedLines.push(`level ${k} demand: aclPublic=${dOpen ? "NO" : "closed"}, decrypt=${dTry}`);
    sealedLines.push(`level ${k} crowd: aclPublic=${cOpen ? "NO" : "closed"}, decrypt=${cTry}`);
    if (dOpen || cOpen || dTry !== "refused" || cTry !== "refused") process.exitCode = 1;
  }
  for (let i = 0; i < wallets.length; i++) {
    const maxH = await publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "maxLevel", args: [wallets[i].account!.address] });
    const ownerAllowed = await publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "persistAllowed", args: [maxH, wallets[i].account!.address] });
    const auditorAllowed = plan.usesNamedAuditor
      ? await publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "persistAllowed", args: [maxH, creatorAccount.address] })
      : false;
    const pubOpen = await isPublic(maxH);
    const pubTry = await tryOpen(maxH);
    sealedLines.push(`${names[i]} maxLevel: ownerAllowed=${ownerAllowed}, auditorAllowed=${auditorAllowed}, aclPublic=${pubOpen}, decrypt=${pubTry}`);
    if (!ownerAllowed || auditorAllowed || pubOpen || pubTry !== "refused") process.exitCode = 1;
  }

  if (args.scenario === "failed") {
    sealedLines.unshift(`two zeros opened: clearingLevel=${clearingLevel}, revealedTotal=${revealedTotal}`);
    if (clearingLevel !== 0 || revealedTotal !== 0n) process.exitCode = 1;
    writeFileSync(run.file("total-sealed.txt"), `${sealedLines.join("\n")}\n`);

    const restoredLines: string[] = [];
    for (let i = 0; i < wallets.length; i++) {
      await run.tx(publicClient, `${names[i]}.refund`, names[i], call(wallets[i], { address: L, abi: PRICE_LAUNCHER_ABI, functionName: "refund", gas: 3_000_000n }));
      const h = await publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [wallets[i].account!.address] });
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([{ encryptedValue: h, contractAddress: cUsd }]));
      const ok = BigInt(clear[h] as bigint) === BigInt(amounts.wraps[names[i]]);
      restoredLines.push(`${names[i]}: balance equals wrapped amount (100% refunded): ${ok ? "yes" : "NO"}`);
      if (!ok) process.exitCode = 1;
    }
    writeFileSync(run.file("balances-restored.txt"), `${restoredLines.join("\n")}\n`);
  } else {
    writeFileSync(run.file("price-limit-sealed.txt"), `${sealedLines.join("\n")}\n`);
    const [token, shareToken, taxVault, reservedUnits, excessUnits] = await Promise.all([
      publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "launchedToken" }),
      publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "shareToken" }),
      publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "taxVault" }),
      publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "reservedUnits" }),
      publicClient.readContract({ address: L, abi: PRICE_LAUNCHER_ABI, functionName: "excessUnits" }),
    ]);
    run.writeJson("addresses.json", { ...addrs, token, shareToken, taxVault, clearingLevel, revealedTotal: revealedTotal.toString() });

    const claimRecords: Array<{ label: string; isWinner: boolean; stepTx: StepTx }> = [];
    const shares: Record<string, string> = {};
    for (let i = 0; i < wallets.length; i++) {
      const name = names[i];
      const addr = wallets[i].account!.address;
      const receipt = await run.tx(publicClient, `${name}.claimTo`, name, call(wallets[i], { address: L, abi: PRICE_LAUNCHER_ABI, functionName: "claimTo", args: [addr], gas: 4_000_000n }));
      const tx = await publicClient.getTransaction({ hash: receipt.transactionHash });
      const blockLogs = await publicClient.getLogs({ address: EXECUTOR as Address, fromBlock: receipt.blockNumber, toBlock: receipt.blockNumber });
      const firstTxInBlock = Math.min(...blockLogs.map((l) => l.transactionIndex));
      const isWinner = amounts.maxLevels[name] >= clearingLevel;
      claimRecords.push({
        label: name,
        isWinner,
        stepTx: {
          step: "claimTo",
          gasUsed: receipt.gasUsed,
          input: tx.input,
          shape: receipt.logs.map((l) => `${l.address}:${l.topics[0]}:${l.topics.length}:${l.data.length}`).join(),
          opensBlock: firstTxInBlock === receipt.transactionIndex,
          opensRaise: false,
        },
      });
      const [sH, qH] = await Promise.all([
        publicClient.readContract({ address: shareToken, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] }),
        publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] }),
      ]);
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([
        { encryptedValue: sH, contractAddress: shareToken },
        { encryptedValue: qH, contractAddress: cUsd },
      ]));
      const gotShares = BigInt(clear[sH] as bigint);
      const gotQuote = BigInt(clear[qH] as bigint);
      shares[name] = gotShares.toString();
      const put = BigInt(amounts.contributions[name]);
      const wrapped = BigInt(amounts.wraps[name]);
      const expectedShares = isWinner ? (put * reservedUnits) / revealedTotal : 0n;
      const expectedQuote = isWinner ? wrapped - put + (put * excessUnits) / revealedTotal : wrapped;
      if (gotShares !== expectedShares || gotQuote !== expectedQuote) {
        throw new Error(`${name} claim mismatch (winner=${isWinner})`);
      }
    }
    amounts.shares = shares;
    run.writeJson("amounts.private.json", amounts);

    const uniformity = checkWinnerLoserUniformity(claimRecords);
    const uLines = [
      `winner vs loser claimTo() uniformity: ${uniformity.uniform ? "PASS" : "FAIL"} (${uniformity.winners} winners, ${uniformity.losers} losers)`,
      ...uniformity.rows.flatMap((r) => [
        `  ${r.step} (${r.selector}): inputBytes=${r.inputBytes.join("/")}, uniform=${r.uniform}`,
        ...r.groups.map((g) => `    ${g.position}: ${g.wallets} wallets at ${g.gas} gas (net of calldata)`),
      ]),
    ];
    writeFileSync(run.file("winner-loser-uniformity.txt"), `${uLines.join("\n")}\n`);
    if (!uniformity.uniform) process.exitCode = 1;

    // Trade on Flap v2Router and verify CrowdTaxVault pays dividends to winners only.
    const trader = wallets[3];
    const spend = parseEther("2500");
    const held = () => publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [trader.account!.address] });
    const swap = (path: Address[], getAmt: () => Promise<bigint>, gas: bigint) => async (gasPrice: bigint) =>
      call(trader, {
        address: v2Router, abi: ROUTER_ABI, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
        args: [await getAmt(), 0n, path, trader.account!.address, BigInt(Math.floor(Date.now() / 1000) + 1200)], gas,
      })(gasPrice);
    await run.tx(publicClient, "swap.mint", names[3], call(trader, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [trader.account!.address, spend], gas: 200_000n }));
    await run.tx(publicClient, "swap.approve", names[3], call(trader, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [v2Router, spend], gas: 120_000n }));
    await run.tx(publicClient, "swap.buy", names[3], swap([quoteUsd, token], async () => spend, 2_000_000n));
    await run.tx(publicClient, "swap.approveToken", names[3], async (gasPrice) =>
      call(trader, { address: token, abi: ERC20_ABI, functionName: "approve", args: [v2Router, await held()], gas: 120_000n })(gasPrice));
    await run.tx(publicClient, "swap.sell", names[3], swap([token, quoteUsd], async () => ((await held()) * 8n) / 10n, 3_000_000n));
    await run.tx(publicClient, "vault.syncRevenue", names[0], call(wallets[0], { address: taxVault, abi: VAULT_ABI, functionName: "syncRevenue", gas: 3_000_000n }));
    if ((await publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "totalRevenueSynced" })) === 0n) {
      throw new Error("vault took in no trading tax");
    }
    const divLines: string[] = [];
    for (let i = 0; i < wallets.length; i++) {
      const name = names[i];
      const addr = wallets[i].account!.address;
      const relayed = i === 1;
      const receipt = await run.tx(publicClient, `${name}.dividend`, name, async (gasPrice) => {
        if (!relayed) return call(wallets[i], { address: taxVault, abi: VAULT_ABI, functionName: "claim", gas: 4_000_000n })(gasPrice);
        const dl = BigInt(Math.floor(Date.now() / 1000) + 3600);
        const nonce = await publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "claimNonces", args: [addr] });
        const sig = await wallets[i].signTypedData({
          account: wallets[i].account!,
          ...claimTypedData({ kind: "vault", chainId: 97, verifyingContract: taxVault, contributor: addr, recipient: addr, relayer: wallets[0].account!.address, nonce, deadline: dl }),
        } as never);
        return call(wallets[0], { address: taxVault, abi: VAULT_ABI, functionName: "claimToWithSig", args: [addr, addr, wallets[0].account!.address, dl, sig], gas: 4_000_000n })(gasPrice);
      });
      const at = receipt.blockNumber;
      const [before, after, paidAfter, acc] = await Promise.all([
        publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr], blockNumber: at - 1n }),
        publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr], blockNumber: at }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "claimedTax", args: [addr], blockNumber: at }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "accRevenuePerUnit", blockNumber: at }),
      ]);
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([
        { encryptedValue: before, contractAddress: cUsd },
        { encryptedValue: after, contractAddress: cUsd },
        { encryptedValue: paidAfter, contractAddress: taxVault },
      ]));
      const [s, e, ent] = [before, after, paidAfter].map((h) => BigInt(clear[h] as bigint));
      const isWinner = amounts.maxLevels[name] >= clearingLevel;
      const effective = isWinner ? BigInt(amounts.contributions[name]) : 0n;
      const ok = isWinner
        ? payoutMatches(effective, s, e, { kind: "dividend", accumulator: acc, paidBefore: 0n, paidAfter: ent })
        : e === s && ent === 0n;
      divLines.push(`${name} (${isWinner ? "winner" : "loser"}${relayed ? ", relayed" : ""}): dividend exact=${ok ? "yes" : "NO"}`);
      if (!ok) process.exitCode = 1;
    }
    writeFileSync(run.file("dividends-checked.txt"), `${divLines.join("\n")}\n`);
  }

  run.markdown();
  creatorSdk.terminate();
  if (process.exitCode) throw new Error("one or more privacy/accounting checks failed");
  console.log(`[proven] ${args.scenario} recorded at ${run.dir}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parsePriceRunArgs(process.argv.slice(2));
  runLive(args)
    .then(() => process.exit(process.exitCode ?? 0))
    .catch((err) => {
      const short = (err as { shortMessage?: string }).shortMessage;
      console.error(short ?? (err instanceof Error ? err.message.split("\n")[0] : String(err).split("\n")[0]));
      process.exit(1);
    });
}
