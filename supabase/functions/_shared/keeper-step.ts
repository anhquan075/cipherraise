// One step of a raise: read its state, then send the one permissionless call that moves it forward.
// Shared by the long-running keeper (scripts/keeper.ts) and the scheduled one (../keeper).
// No Node APIs here, so it also runs in Deno.
import { createPublicClient, createWalletClient, parseAbi, parseAbiItem, type Address, type Hex } from "viem";
import {
  assertReceiptSucceeded,
  decideAction,
  gasPriceWithFloor,
  isRevert,
  LAUNCH_GAS_LIMIT,
  poolUnits,
  runFinalizeStep,
  runLaunchStep,
  type LauncherSnapshot,
} from "./keeper-decision.ts";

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

/** What a price-limit raise (ConfidentialPriceLauncher) has in place of `totalRaised` and the one-number `finalize`. */
const PRICE_ABI = parseAbi([
  "function LEVELS() view returns (uint8)",
  "function openedLevel() view returns (bytes32)",
  "function openedDemand() view returns (bytes32)",
  "function poolUnits() view returns (uint64)",
  "function finalize(uint8 level, uint64 demandUnits, bytes decryptionProof)",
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

export const LAUNCHER_CREATED_EVENT = parseAbiItem(
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
);

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function log(message: string, extra?: unknown) {
  const stamp = new Date().toISOString();
  if (extra === undefined) console.log(`${stamp} [keeper] ${message}`);
  else console.log(`${stamp} [keeper] ${message}`, extra);
}

/** Short, key-free error text. viem errors carry `shortMessage`; everything else falls back to `message`. */
export function errorText(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { shortMessage?: string; message?: string; details?: string };
    const head = (e.shortMessage ?? e.message ?? String(err)).split("\n")[0];
    return (e.details ? `${head}: ${e.details}` : head).slice(0, 300);
  }
  return String(err).slice(0, 300);
}

/** One proof covers all the handles, in the order given. */
async function decryptWithRetry(sdk: Decryptor, handles: Hex[], label: string) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues(handles);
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
  /** True for a price-limit raise. Read only once the raise has closed. */
  priced?: boolean;
  taxVault?: Address;
}

/** The one part of the Zama SDK a step needs, so a host that cannot run the whole SDK can supply its own. */
export interface Decryptor {
  decryption: {
    decryptPublicValues(handles: Hex[]): Promise<{
      clearValues: Record<Hex, string | number | bigint | boolean | undefined>;
      decryptionProof: Hex;
    }>;
  };
}

export interface Ctx {
  publicClient: PublicClient;
  walletClient: WalletClient;
  sdk: Decryptor;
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
export type StepResult =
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

/**
 * Whether this is a price-limit raise. Only those have `LEVELS`, so the contract itself rejecting the read is the "no".
 * Any other failure is thrown: guessing wrong after a network error could end in an abort.
 */
async function isPriced(ctx: Ctx, launcher: Address): Promise<boolean> {
  const known = await launcherImmutables(ctx, launcher);
  if (known.priced === undefined) {
    try {
      await ctx.publicClient.readContract({ address: launcher, abi: PRICE_ABI, functionName: "LEVELS" });
      known.priced = true;
    } catch (err) {
      if (!isRevert(err)) throw err;
      known.priced = false;
    }
  }
  return known.priced;
}

/** What the raise puts in the pool, in quote units. */
async function readPoolUnits(ctx: Ctx, launcher: Address): Promise<bigint> {
  if (await isPriced(ctx, launcher)) {
    return ctx.publicClient.readContract({ address: launcher, abi: PRICE_ABI, functionName: "poolUnits" });
  }
  const [revealedTotal, hardCap] = await Promise.all([
    readLauncher(ctx, launcher, "revealedTotal"),
    readLauncher(ctx, launcher, "hardCap"),
  ]);
  return poolUnits(BigInt(revealedTotal), BigInt(hardCap));
}

/** Publishes what the close opened: a price level with the demand at it, or the total of an ordinary raise. */
async function finalizeRaise(ctx: Ctx, launcher: Address) {
  if (!(await isPriced(ctx, launcher))) {
    const handle = (await readLauncher(ctx, launcher, "totalRaised")) as Hex;
    const res = await decryptWithRetry(ctx.sdk, [handle], "totalRaised");
    const plainTotal = clearBigInt(res.clearValues, handle, "totalRaised");
    return send(ctx, `${launcher} finalized plainTotal=${plainTotal}`, {
      address: launcher,
      abi: LAUNCHER_ABI,
      functionName: "finalize",
      args: [plainTotal, res.decryptionProof],
      gas: 2_000_000n,
    } as never);
  }
  const [levelHandle, demandHandle] = await Promise.all([
    ctx.publicClient.readContract({ address: launcher, abi: PRICE_ABI, functionName: "openedLevel" }),
    ctx.publicClient.readContract({ address: launcher, abi: PRICE_ABI, functionName: "openedDemand" }),
  ]);
  const res = await decryptWithRetry(ctx.sdk, [levelHandle, demandHandle], "final price");
  const level = clearBigInt(res.clearValues, levelHandle, "openedLevel");
  const demand = clearBigInt(res.clearValues, demandHandle, "openedDemand");
  return send(ctx, `${launcher} finalized level=${level} demand=${demand}`, {
    address: launcher,
    abi: PRICE_ABI,
    functionName: "finalize",
    args: [Number(level), demand, res.decryptionProof],
    gas: 2_000_000n,
  } as never);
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
    const [adapter, pool] = await Promise.all([read("quoteAdapter"), readPoolUnits(ctx, launcher)]);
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
    snapshot.unwrapArrived = balance >= pool * rate;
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
        // An ordinary close takes well under a million. Finding a price among eight levels took 1.2 million in the tests.
        gas: 1_900_000n,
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
            const res = await decryptWithRetry(ctx.sdk, [handle], "nonzeroCount");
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
          finalize: () => finalizeRaise(ctx, launcher),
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
      const dec = await decryptWithRetry(ctx.sdk, [reqId as Hex], "unwrapRequestId");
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
