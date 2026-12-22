import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  parseAbiItem,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  assertReceiptSucceeded,
  decideAction,
  gasPriceWithFloor,
  LAUNCH_GAS_LIMIT,
  poolUnits,
  runFinalizeStep,
  runLaunchStep,
  type LauncherSnapshot,
} from "./keeper-decision.ts";

const deployments = JSON.parse(
  readFileSync(new URL("../apps/web/src/data/bsc-testnet.json", import.meta.url), "utf8"),
) as { cipherraise: { launcherFactory: Address; blockNumber: number } };

const LAUNCHER_ABI = parseAbi([
  "function state() view returns (uint8)",
  "function saleDeadline() view returns (uint64)",
  "function closedAt() view returns (uint64)",
  "function CLOSE_TIMEOUT() view returns (uint64)",
  "function finalizedAt() view returns (uint64)",
  "function ABORT_LAUNCH_DELAY() view returns (uint64)",
  "function cQuote() view returns (address)",
  "function quoteAdapter() view returns (address)",
  "function totalRaised() view returns (bytes32)",
  "function nonzeroCount() view returns (bytes32)",
  "function revealedTotal() view returns (uint64)",
  "function hardCap() view returns (uint64)",
  "function unwrapRequestId() view returns (bytes32)",
  "function launchedToken() view returns (address)",
  "function launchedPool() view returns (address)",
  "function shareToken() view returns (address)",
  "function taxVault() view returns (address)",
  "function close()",
  "function confirmCrowd(uint64 plainCount, bytes decryptionProof)",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function launch()",
  "function abortLaunch()",
  "function abortStalledClose()",
]);

const VAULT_ABI = parseAbi(["function syncRevenue() returns (uint64 addedUnits)"]);

const ADAPTER_ABI = parseAbi([
  "function underlyingToken() view returns (address)",
  "function rate() view returns (uint256)",
]);

const ERC20_ABI = parseAbi(["function balanceOf(address) view returns (uint256)"]);

const CQUOTE_ABI = parseAbi([
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
]);

const LAUNCHER_CREATED_EVENT = parseAbiItem(
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
);

const LOW_BALANCE_WEI = 20_000_000_000_000_000n; // 0.02 tBNB
const MAX_BACKOFF_MS = 5 * 60_000;
/** Raise B (docs/limits.md): held in Closing until 26 Dec 2026 08:54 UTC for the live abortStalledClose proof. */
const DEFAULT_IGNORED_LAUNCHERS = "0xC48b130D11f284FF9964A63F238cc8E69f71D446";

export function parseIgnoredLaunchers(raw = process.env.KEEPER_IGNORE_LAUNCHERS ?? DEFAULT_IGNORED_LAUNCHERS): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean),
  );
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function log(message: string, extra?: unknown) {
  const stamp = new Date().toISOString();
  if (extra === undefined) console.log(`${stamp} [keeper] ${message}`);
  else console.log(`${stamp} [keeper] ${message}`, extra);
}

/** Short, key-free error text. viem errors carry `shortMessage`; everything else falls back to `message`. */
function errorText(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { shortMessage?: string; message?: string; details?: string };
    const head = (e.shortMessage ?? e.message ?? String(err)).split("\n")[0];
    return (e.details ? `${head}: ${e.details}` : head).slice(0, 300);
  }
  return String(err).slice(0, 300);
}

function printHelp() {
  console.log(`CipherRaise keeper: drives every raise forward with permissionless calls.

Usage:
  PRIVATE_KEY=0x... ./node_modules/.bin/tsx scripts/keeper.ts [--watch]
  LAUNCHER_ADDR=0x... PRIVATE_KEY=0x... ./node_modules/.bin/tsx scripts/keeper.ts [--watch]

Modes:
  default       Watch every launcher created by the factory in apps/web/src/data/bsc-testnet.json
  LAUNCHER_ADDR Watch that one launcher only

Options:
  --watch       Keep running (hosted mode). Without it, one pass is made and the process exits.
  --help        Show this help

Environment:
  PRIVATE_KEY / PRIVATE_KEY_FILE  Funded testnet key. Prefer PRIVATE_KEY_FILE (a mounted secret); never commit either.
  BSC_TESTNET_RPC_URL             RPC endpoint (default: publicnode)
  FACTORY_ADDR                    Override the launcher factory
  KEEPER_FROM_BLOCK               First block to scan for launchers (overrides everything below)
  KEEPER_STATE_FILE               Saves the scan cursor so a restart does not rescan (use a mounted volume)
  KEEPER_LOOKBACK_DAYS            First-run scan window when no cursor exists (default 7)
  KEEPER_EXTRA_LAUNCHERS          Comma-separated launcher addresses to watch even if the log scan cannot see them
  KEEPER_IGNORE_LAUNCHERS         Comma-separated launcher addresses to skip (defaults to Raise B until 26 Dec 2026 08:54 UTC)
  KEEPER_POLL_MS                  Pause between passes in --watch mode (default 15000)
  KEEPER_VAULT_SYNC_MS            How often to check a launched raise for new tax revenue (default 600000)
  KEEPER_HEALTH_PORT              If set, serve GET /healthz on this port`);
}

function readKey(): Hex {
  const file = process.env.PRIVATE_KEY_FILE;
  const raw = file ? readFileSync(file, "utf8").trim() : process.env.PRIVATE_KEY;
  if (!raw) throw new Error("Set PRIVATE_KEY_FILE or PRIVATE_KEY (pass --help for usage)");
  return (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
}

async function decryptWithRetry(sdk: ZamaSDK, handle: Hex, label: string) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues([handle]);
    } catch (err) {
      log(`${label} relayer attempt ${attempt}/12 failed (${errorText(err)}); retrying in 5s...`);
      if (attempt === 12) throw err;
      await sleep(5000);
    }
  }
  throw new Error(`Relayer decryption failed for ${label}`);
}

/** Read one decrypted value as a bigint, failing loudly if the relayer did not return it. */
function clearBigInt(values: Record<Hex, string | number | bigint | boolean | undefined>, handle: Hex, label: string) {
  const value = values[handle];
  if (value === undefined) throw new Error(`Relayer returned no clear value for ${label}`);
  return BigInt(value);
}

type PublicClient = ReturnType<typeof createPublicClient>;
type WalletClient = ReturnType<typeof createWalletClient>;

/** Launcher values that never change once set: constants, `saleDeadline` (set at init) and `taxVault` (set at launch). */
interface LauncherImmutables {
  saleDeadline: bigint;
  closeTimeout: bigint;
  abortLaunchDelay: bigint;
  taxVault?: Address;
}

interface Ctx {
  publicClient: PublicClient;
  walletClient: WalletClient;
  sdk: ZamaSDK;
  immutables: Map<Address, LauncherImmutables>;
  /** Latest block timestamp, read once per pass and cleared after each transaction or failed step. */
  chainNow?: bigint;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

async function chainNow(ctx: Ctx): Promise<bigint> {
  ctx.chainNow ??= (await ctx.publicClient.getBlock({ blockTag: "latest" })).timestamp;
  return ctx.chainNow;
}

/** Outcome of one pass over one launcher. */
type StepResult =
  | { kind: "progressed" } // a transaction was sent; look again straight away
  | { kind: "waiting"; seconds: bigint }
  | { kind: "idle" } // launched; nothing to do until more tax revenue arrives
  | { kind: "done" };

async function send(ctx: Ctx, label: string, request: Parameters<WalletClient["writeContract"]>[0]) {
  // Explicit legacy gas price: a zero fee estimate from the RPC would otherwise strand the transaction.
  const gasPrice = gasPriceWithFloor(await ctx.publicClient.getGasPrice());
  const hash = await ctx.walletClient.writeContract({ ...request, gasPrice } as never);
  const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash });
  ctx.chainNow = undefined;
  assertReceiptSucceeded(receipt, label, hash);
  log(`${label} tx=${hash}`);
}

function readLauncher<T extends (typeof LAUNCHER_ABI)[number]["name"]>(ctx: Ctx, launcher: Address, functionName: T) {
  return ctx.publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName } as never) as Promise<never>;
}

async function launcherImmutables(ctx: Ctx, launcher: Address): Promise<LauncherImmutables> {
  const cached = ctx.immutables.get(launcher);
  if (cached) return cached;
  const [saleDeadline, closeTimeout, abortLaunchDelay] = await Promise.all([
    readLauncher(ctx, launcher, "saleDeadline"),
    readLauncher(ctx, launcher, "CLOSE_TIMEOUT"),
    readLauncher(ctx, launcher, "ABORT_LAUNCH_DELAY"),
  ]);
  const values = {
    saleDeadline: BigInt(saleDeadline),
    closeTimeout: BigInt(closeTimeout),
    abortLaunchDelay: BigInt(abortLaunchDelay),
  };
  // saleDeadline is zero only before initialize(); never cache that.
  if (values.saleDeadline !== 0n) ctx.immutables.set(launcher, values);
  return values;
}

async function readSnapshot(ctx: Ctx, launcher: Address): Promise<LauncherSnapshot> {
  const read = <T extends (typeof LAUNCHER_ABI)[number]["name"]>(functionName: T) =>
    readLauncher(ctx, launcher, functionName);

  const [now, state, closedAt, finalizedAt, immutables] = await Promise.all([
    chainNow(ctx),
    read("state"),
    read("closedAt"),
    read("finalizedAt"),
    launcherImmutables(ctx, launcher),
  ]);

  const snapshot: LauncherSnapshot = {
    state: Number(state),
    now,
    saleDeadline: immutables.saleDeadline,
    closedAt: BigInt(closedAt),
    closeTimeout: immutables.closeTimeout,
    finalizedAt: BigInt(finalizedAt),
    abortLaunchDelay: immutables.abortLaunchDelay,
    unwrapArrived: false,
  };

  // Only the Unwrapping state needs the extra reads: has the unwrapped quote reached the launcher yet?
  if (snapshot.state === 3) {
    const [adapter, revealedTotal, hardCap] = await Promise.all([read("quoteAdapter"), read("revealedTotal"), read("hardCap")]);
    const [underlying, rate] = await Promise.all([
      ctx.publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
      ctx.publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "rate" }),
    ]);
    const balance = await ctx.publicClient.readContract({
      address: underlying,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [launcher],
    });
    snapshot.unwrapArrived = balance >= poolUnits(BigInt(revealedTotal), BigInt(hardCap)) * rate;
  }
  return snapshot;
}

export async function stepLauncher(ctx: Ctx, launcher: Address): Promise<StepResult> {
  const snapshot = await readSnapshot(ctx, launcher);
  const action = decideAction(snapshot);

  switch (action.kind) {
    case "wait":
      log(`${launcher} Open; ${action.seconds}s until saleDeadline`);
      return { kind: "waiting", seconds: action.seconds };

    case "close":
      await send(ctx, `${launcher} closed`, {
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "close",
        gas: 1_000_000n,
      } as never);
      return { kind: "progressed" };

    case "confirmCrowd": {
      await runFinalizeStep(
        {
          finalize: async () => {
            const handle = (await ctx.publicClient.readContract({
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "nonzeroCount",
            })) as Hex;
            const res = await decryptWithRetry(ctx.sdk, handle, "nonzeroCount");
            const plainCount = clearBigInt(res.clearValues, handle, "nonzeroCount");
            await send(ctx, `${launcher} confirmCrowd plainCount=${plainCount}`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "confirmCrowd",
              args: [plainCount, res.decryptionProof],
              gas: 1_500_000n,
            } as never);
          },
          abortStalledClose: async () => {
            await send(ctx, `${launcher} aborted stalled crowd check`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "abortStalledClose",
              gas: 1_000_000n,
            } as never);
          },
        },
        action.abortIfFails,
        (err) => log(`${launcher} confirmCrowd failed after CLOSE_TIMEOUT (${errorText(err)}); aborting so contributors can refund`),
      );
      return { kind: "progressed" };
    }

    case "finalize": {
      await runFinalizeStep(
        {
          finalize: async () => {
            const handle = (await ctx.publicClient.readContract({
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "totalRaised",
            })) as Hex;
            const res = await decryptWithRetry(ctx.sdk, handle, "totalRaised");
            const plainTotal = clearBigInt(res.clearValues, handle, "totalRaised");
            await send(ctx, `${launcher} finalized plainTotal=${plainTotal}`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "finalize",
              args: [plainTotal, res.decryptionProof],
              gas: 2_000_000n,
            } as never);
          },
          abortStalledClose: () =>
            send(ctx, `${launcher} aborted stalled close`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "abortStalledClose",
              gas: 500_000n,
            } as never),
        },
        action.abortIfFails,
        (err) =>
          log(`${launcher} finalize failed after CLOSE_TIMEOUT (${errorText(err)}); aborting so contributors can refund`),
      );
      return { kind: "progressed" };
    }

    case "finalizeUnwrap": {
      const [cQuote, reqId] = await Promise.all([
        ctx.publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "cQuote" }),
        ctx.publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" }),
      ]);
      const dec = await decryptWithRetry(ctx.sdk, reqId as Hex, "unwrapRequestId");
      const plainUnwrap = clearBigInt(dec.clearValues, reqId as Hex, "unwrapRequestId");
      await send(ctx, `${launcher} finalized cQuote unwrap amount=${plainUnwrap}`, {
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "finalizeUnwrap",
        args: [reqId as Hex, plainUnwrap, dec.decryptionProof],
        gas: 1_500_000n,
      } as never);
      return { kind: "progressed" };
    }

    case "launch": {
      await runLaunchStep(
        {
          launch: async () => {
            // Simulate first: a launch that would revert costs nothing this way, instead of up to
            // LAUNCH_GAS_LIMIT of gas on every retry. A revert here is what justifies an abort after the window.
            await ctx.publicClient.simulateContract({
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "launch",
              account: ctx.walletClient.account,
              gas: LAUNCH_GAS_LIMIT,
            } as never);
            await send(ctx, `${launcher} launched token on Flap Portal`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "launch",
              gas: LAUNCH_GAS_LIMIT,
            } as never);
          },
          abortLaunch: () =>
            send(ctx, `${launcher} aborted launch`, {
              address: launcher,
              abi: LAUNCHER_ABI,
              functionName: "abortLaunch",
              gas: 1_500_000n,
            } as never),
        },
        action.abortIfFails,
        (err) =>
          log(`${launcher} launch reverted after the abort delay (${errorText(err)}); aborting so contributors can refund`),
      );
      return { kind: "progressed" };
    }

    case "syncVault": {
      const immutables = ctx.immutables.get(launcher);
      const vault = immutables?.taxVault ?? ((await readLauncher(ctx, launcher, "taxVault")) as Address);
      if (vault === ZERO_ADDRESS) return { kind: "idle" };
      if (immutables) immutables.taxVault = vault;

      // Simulate first: only pay gas when the vault would actually wrap new tax revenue.
      const { result } = await ctx.publicClient.simulateContract({
        address: vault,
        abi: VAULT_ABI,
        functionName: "syncRevenue",
        account: ctx.walletClient.account,
      });
      if (result > 0n) {
        await send(ctx, `${launcher} synced ${result} units of tax revenue in vault ${vault}`, {
          address: vault,
          abi: VAULT_ABI,
          functionName: "syncRevenue",
          gas: 1_500_000n,
        } as never);
      }
      return { kind: "idle" };
    }

    case "done":
      log(`${launcher} done: ${action.reason}`);
      return { kind: "done" };
  }
}

interface Tracked {
  nextAttemptAt: number;
  failures: number;
  finished: boolean;
}

async function discoverLaunchers(
  publicClient: PublicClient,
  factory: Address,
  fromBlock: bigint,
): Promise<{ launchers: Address[]; nextFromBlock: bigint; error?: string }> {
  const latest = await publicClient.getBlockNumber();
  const found: Address[] = [];
  // Public BSC testnet RPCs reject wider getLogs ranges (40,000 blocks failed; 10,000 works).
  const CHUNK = 10_000n;
  let cursor = fromBlock;
  while (cursor <= latest) {
    const toBlock = cursor + CHUNK - 1n < latest ? cursor + CHUNK - 1n : latest;
    let logs: Awaited<ReturnType<typeof publicClient.getLogs<typeof LAUNCHER_CREATED_EVENT>>> | undefined;
    for (let attempt = 1; attempt <= 4 && !logs; attempt++) {
      try {
        logs = await publicClient.getLogs({
          address: factory,
          event: LAUNCHER_CREATED_EVENT,
          fromBlock: cursor,
          toBlock,
        });
      } catch (err) {
        const text = errorText(err);
        if (/pruned/i.test(text)) {
          // The node no longer has this history and never will: retrying is pointless, so skip the chunk.
          log(
            `WARNING: blocks ${cursor}-${toBlock} are pruned on this RPC; launchers created there are not discovered. ` +
              `Use KEEPER_EXTRA_LAUNCHERS or an archive RPC for older raises.`,
          );
          logs = [];
          break;
        }
        if (attempt === 4) {
          // Keep what was found so far and resume from this chunk on the next pass.
          return { launchers: found, nextFromBlock: cursor, error: text };
        }
        await sleep(1000 * 2 ** (attempt - 1));
      }
    }
    for (const l of logs ?? []) found.push(l.args.launcher as Address);
    cursor = toBlock + 1n;
  }
  return { launchers: found, nextFromBlock: latest + 1n };
}

/**
 * First block to scan for launchers. `blockNumber` in the deployments JSON is not usable here: it is far
 * below the chain tip, and a scan from it would take thousands of requests. So: an explicit
 * KEEPER_FROM_BLOCK wins, then a cursor saved by a previous run, then the last KEEPER_LOOKBACK_DAYS days
 * (default 7; a raise can run up to 30 days, so raise it, or pass LAUNCHER_ADDR, for older ones).
 */
async function initialFromBlock(publicClient: PublicClient, stateFile: string | undefined): Promise<bigint> {
  if (process.env.KEEPER_FROM_BLOCK) return BigInt(process.env.KEEPER_FROM_BLOCK);
  if (stateFile && existsSync(stateFile)) {
    try {
      const saved = JSON.parse(readFileSync(stateFile, "utf8")) as { fromBlock?: string };
      if (saved.fromBlock) return BigInt(saved.fromBlock);
    } catch {
      log(`state file ${stateFile} is unreadable; ignoring it`);
    }
  }
  const days = Number(process.env.KEEPER_LOOKBACK_DAYS ?? 7);
  const latest = await publicClient.getBlockNumber();
  const sample = 100_000n;
  const [newer, older] = await Promise.all([
    publicClient.getBlock({ blockNumber: latest }),
    publicClient.getBlock({ blockNumber: latest - sample }),
  ]);
  const seconds = Number(newer.timestamp - older.timestamp);
  const blocksPerDay = seconds > 0 ? (Number(sample) / seconds) * 86_400 : 100_000;
  const back = BigInt(Math.ceil(blocksPerDay * days));
  return latest > back ? latest - back : 0n;
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }

  const watch = process.argv.includes("--watch");
  const pollMs = Number(process.env.KEEPER_POLL_MS ?? 15_000);
  const vaultSyncMs = Number(process.env.KEEPER_VAULT_SYNC_MS ?? 600_000);
  const singleLauncher = process.env.LAUNCHER_ADDR as Address | undefined;
  const factory = (process.env.FACTORY_ADDR ?? deployments.cipherraise.launcherFactory) as Address;
  const stateFile = process.env.KEEPER_STATE_FILE;
  const extraLaunchers = (process.env.KEEPER_EXTRA_LAUNCHERS ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean) as Address[];
  const ignoredLaunchers = parseIgnoredLaunchers();

  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const account = privateKeyToAccount(readKey());
  const chain = {
    id: 97,
    name: "BNB Smart Chain Testnet",
    nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
    contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11", blockCreated: 17_422_483 } },
  } as const;

  // Multicall3 lets concurrent eth_calls in one tick share a single request to the rate-limited public RPC.
  const publicClient = createPublicClient({ chain, transport: http(rpc), batch: { multicall: true } });
  const walletClient = createWalletClient({ account, chain, transport: http(rpc) });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [bscTestnet],
      publicClient,
      walletClient,
      relayers: { [bscTestnet.id]: node() },
    }),
  );
  const ctx: Ctx = { publicClient, walletClient, sdk, immutables: new Map() };

  // Where to start looking for launchers: an explicit block, else the saved cursor, else a recent window.
  let fromBlock = await initialFromBlock(publicClient, stateFile);

  const tracked = new Map<Address, Tracked>();
  const health = { lastPassAt: 0, lastError: "" };
  let stopping = false;
  let lowBalanceWarnedAt = 0;

  const healthPort = process.env.KEEPER_HEALTH_PORT;
  const server = healthPort
    ? createServer((req, res) => {
        if (req.url !== "/healthz") {
          res.writeHead(404).end();
          return;
        }
        // Unhealthy when passes have stopped for several poll intervals.
        const stale = health.lastPassAt === 0 || Date.now() - health.lastPassAt > Math.max(pollMs * 6, 120_000);
        res.writeHead(stale ? 503 : 200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            ok: !stale,
            launchers: tracked.size,
            active: [...tracked.values()].filter((t) => !t.finished).length,
            lastPassAt: health.lastPassAt ? new Date(health.lastPassAt).toISOString() : null,
            lastError: health.lastError || null,
          }),
        );
      }).listen(Number(healthPort))
    : undefined;

  const stop = () => {
    stopping = true;
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);

  log(
    `keeper address ${account.address}; ${singleLauncher ? `launcher ${singleLauncher}` : `factory ${factory}`}${ignoredLaunchers.size ? `; ignoring ${ignoredLaunchers.size}` : ""}`,
  );

  try {
    do {
      if (singleLauncher) {
        if (!ignoredLaunchers.has(singleLauncher.toLowerCase()) && !tracked.has(singleLauncher)) {
          tracked.set(singleLauncher, { nextAttemptAt: 0, failures: 0, finished: false });
        }
      } else {
        for (const l of extraLaunchers) {
          if (ignoredLaunchers.has(l.toLowerCase())) continue;
          if (!tracked.has(l)) tracked.set(l, { nextAttemptAt: 0, failures: 0, finished: false });
        }
        try {
          const { launchers, nextFromBlock, error } = await discoverLaunchers(publicClient, factory, fromBlock);
          fromBlock = nextFromBlock;
          if (error) {
            health.lastError = error;
            log(`launcher discovery stopped early at block ${fromBlock} (${error}); resuming next pass`);
          }
          if (stateFile) writeFileSync(stateFile, JSON.stringify({ fromBlock: fromBlock.toString() }));
          for (const l of launchers) {
            if (ignoredLaunchers.has(l.toLowerCase())) continue;
            if (!tracked.has(l)) {
              tracked.set(l, { nextAttemptAt: 0, failures: 0, finished: false });
              log(`watching new launcher ${l}`);
            }
          }
        } catch (err) {
          health.lastError = errorText(err);
          log(`launcher discovery failed (${health.lastError}); retrying next pass`);
        }
      }

      const balance = await publicClient.getBalance({ address: account.address });
      if (balance < LOW_BALANCE_WEI && Date.now() - lowBalanceWarnedAt > 3_600_000) {
        lowBalanceWarnedAt = Date.now();
        log(`WARNING: keeper balance is low (${balance} wei); fund ${account.address}`);
      }

      ctx.chainNow = undefined;
      for (const [launcher, t] of tracked) {
        if (stopping) break;
        if (t.finished || Date.now() < t.nextAttemptAt) continue;
        try {
          // Drive this launcher until it has to wait; a failure on one launcher never stops the others.
          for (;;) {
            const step = await stepLauncher(ctx, launcher);
            t.failures = 0;
            if (step.kind === "progressed") continue;
            if (step.kind === "done") t.finished = true;
            if (step.kind === "waiting") t.nextAttemptAt = Date.now() + Math.min(Number(step.seconds) * 1000, 60_000);
            if (step.kind === "idle") t.nextAttemptAt = Date.now() + vaultSyncMs;
            break;
          }
        } catch (err) {
          ctx.chainNow = undefined;
          t.failures += 1;
          health.lastError = errorText(err);
          t.nextAttemptAt = Date.now() + Math.min(MAX_BACKOFF_MS, pollMs * 2 ** Math.min(t.failures, 6));
          log(`${launcher} step failed (${health.lastError}); retry in ${Math.round((t.nextAttemptAt - Date.now()) / 1000)}s`);
        }
      }
      health.lastPassAt = Date.now();

      if (!watch) break;
      await sleep(pollMs);
    } while (!stopping);
  } finally {
    server?.close();
    sdk.terminate();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(errorText(err));
      process.exit(1);
    });
}
