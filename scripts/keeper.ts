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
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { errorText, LAUNCHER_CREATED_EVENT, log, sleep, stepLauncher, type Ctx } from "../supabase/functions/_shared/keeper-step.ts";

const readData = (name: string) => JSON.parse(readFileSync(new URL(`../apps/web/src/data/${name}`, import.meta.url), "utf8"));
const deployments = readData("bsc-testnet.json") as { cipherraise: { launcherFactory: Address } };
const priceLimit = readData("price-limit.json") as { launcherFactory: Address };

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

function printHelp() {
  console.log(`CipherRaise keeper: drives every raise forward with permissionless calls.

Usage:
  PRIVATE_KEY=0x... ./node_modules/.bin/tsx scripts/keeper.ts [--watch]
  LAUNCHER_ADDR=0x... PRIVATE_KEY=0x... ./node_modules/.bin/tsx scripts/keeper.ts [--watch]

Modes:
  default       Watch every launcher created by the Flap factory (apps/web/src/data/bsc-testnet.json) and the price-limit
                factory (price-limit.json beside it)
  LAUNCHER_ADDR Watch that one launcher only

Options:
  --watch       Keep running (hosted mode). Without it, one pass is made and the process exits.
  --help        Show this help

Environment:
  PRIVATE_KEY / PRIVATE_KEY_FILE  Funded testnet key. Prefer PRIVATE_KEY_FILE (a mounted secret); never commit either.
  BSC_TESTNET_RPC_URL             RPC endpoint (default: publicnode)
  FACTORY_ADDR                    Watch this launcher factory instead of the two above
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

interface Tracked {
  nextAttemptAt: number;
  failures: number;
  finished: boolean;
}

type PublicClient = ReturnType<typeof createPublicClient>;

async function discoverLaunchers(
  publicClient: PublicClient,
  factories: Address[],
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
          address: factories,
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
  const factories = process.env.FACTORY_ADDR
    ? [process.env.FACTORY_ADDR as Address]
    : [deployments.cipherraise.launcherFactory, priceLimit.launcherFactory];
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
    `keeper address ${account.address}; ${singleLauncher ? `launcher ${singleLauncher}` : `factories ${factories.join(", ")}`}${ignoredLaunchers.size ? `; ignoring ${ignoredLaunchers.size}` : ""}`,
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
          const { launchers, nextFromBlock, error } = await discoverLaunchers(publicClient, factories, fromBlock);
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
