// Pure decision logic for the CipherRaise keeper: given a snapshot of one launcher, say which
// permissionless call (if any) moves it forward. No chain access here, so it can be unit tested.

/** Mirrors `ConfidentialCrowdLauncher.RaiseState`. Only a v3.2.0 raise enters `CheckingCrowd`. */
export const RaiseState = {
  Open: 0,
  Closing: 1,
  Refunding: 2,
  Unwrapping: 3,
  Launched: 4,
  CheckingCrowd: 5,
} as const;

/**
 * What a raise unwraps and puts in the pool: never more than the hard cap. Since v3.3.0 the total can be above it and
 * the rest goes back to contributors as sealed money. Earlier versions refuse such a total, so the rule fits them too.
 */
export const poolUnits = (revealedTotal: bigint, hardCap: bigint) => (revealedTotal > hardCap ? hardCap : revealedTotal);

export interface LauncherSnapshot {
  state: number;
  /** Chain time in seconds (latest block timestamp, not wall clock). */
  now: bigint;
  saleDeadline: bigint;
  closedAt: bigint;
  closeTimeout: bigint;
  finalizedAt: bigint;
  abortLaunchDelay: bigint;
  /** True when the launcher already holds the unwrapped quote it needs to launch. */
  unwrapArrived: boolean;
}

export type KeeperAction =
  | { kind: "wait"; reason: string; seconds: bigint }
  | { kind: "close" }
  /** v3.2.0 only: publish the wallet count before the total. Since v3.3.0 `close` checks both under encryption. */
  | { kind: "confirmCrowd"; abortIfFails: boolean }
  /** `abortIfFails`: the KMS has had longer than `CLOSE_TIMEOUT`, so a failed finalize ends in a refund. */
  | { kind: "finalize"; abortIfFails: boolean }
  | { kind: "finalizeUnwrap" }
  /** `abortIfFails`: the 24 h window has passed, so a failed launch ends in a refund. */
  | { kind: "launch"; abortIfFails: boolean }
  /** Launched: dividends may still be arriving; the vault sync is cheap to simulate first. */
  | { kind: "syncVault" }
  | { kind: "done"; reason: string };

export function decideAction(s: LauncherSnapshot): KeeperAction {
  switch (s.state) {
    case RaiseState.Open:
      if (s.now < s.saleDeadline) {
        return { kind: "wait", reason: "sale still open", seconds: s.saleDeadline - s.now };
      }
      return { kind: "close" };

    case RaiseState.CheckingCrowd:
      return { kind: "confirmCrowd", abortIfFails: s.now >= s.closedAt + s.closeTimeout };

    case RaiseState.Closing:
      return { kind: "finalize", abortIfFails: s.now >= s.closedAt + s.closeTimeout };

    case RaiseState.Unwrapping:
      if (!s.unwrapArrived) return { kind: "finalizeUnwrap" };
      return { kind: "launch", abortIfFails: s.now >= s.finalizedAt + s.abortLaunchDelay };

    case RaiseState.Launched:
      return { kind: "syncVault" };

    case RaiseState.Refunding:
      return { kind: "done", reason: "refunding; contributors pull their own refunds" };

    default:
      return { kind: "done", reason: `unknown state ${s.state}` };
  }
}

/**
 * Gas limit for `launch()`. The earlier live launch on BSC Testnet used 7,867,633 gas. With a creator tranche
 * the launcher also deploys a vesting wallet; a fork run against the real Portal measured 8,752,673 gas with
 * a tranche and 8,160,668 without. The limit keeps about a third of headroom over the larger figure.
 */
export const LAUNCH_GAS_LIMIT = 12_000_000n;

/** A transaction (or simulation) that the contract rejected, as opposed to one that never reached the chain. */
export class RevertedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RevertedError";
  }
}

/** Walks an error and its `cause` chain, so a failure wrapped by viem is still recognised. */
function chainHas(err: unknown, names: readonly string[]): boolean {
  const seen = new Set<unknown>();
  for (let e = err; e && typeof e === "object" && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    if (names.includes((e as { name?: string }).name ?? "")) return true;
  }
  return false;
}

/** True for a reverted receipt or a reverted simulation: the contract itself said no. */
export function isRevert(err: unknown): boolean {
  return chainHas(err, ["RevertedError", "ContractFunctionRevertedError", "ExecutionRevertedError"]);
}

/** True when the failure is about reaching the node (RPC error, timeout), not about what the chain decided. */
export function isTransportError(err: unknown): boolean {
  return chainHas(err, [
    "HttpRequestError",
    "RpcRequestError",
    "TimeoutError",
    "WaitForTransactionReceiptTimeoutError",
  ]);
}

/**
 * A transaction hash only proves the transaction was mined. When the contract reverted it, treat that as a
 * failure so callers (and the abort branches) see it instead of logging a success.
 */
export function assertReceiptSucceeded(receipt: { status: string }, label: string, hash: string): void {
  if (receipt.status !== "success") {
    throw new RevertedError(`${label} reverted on chain (tx=${hash})`);
  }
}

/**
 * Run `attempt`. If it fails, the abort window has opened (`abortIfFails`) and `shouldAbort` accepts the error, run
 * `abort` instead so contributors can take refunds. Otherwise the failure is rethrown, so the caller backs off and
 * tries again. An abort cannot be undone, so each caller decides which failures justify one. An error from `abort`
 * itself is not swallowed.
 */
export async function attemptOrAbort(
  attempt: () => Promise<void>,
  abort: () => Promise<void>,
  abortIfFails: boolean,
  shouldAbort: (err: unknown) => boolean,
  onAbort?: (err: unknown) => void,
): Promise<void> {
  try {
    await attempt();
  } catch (err) {
    if (!abortIfFails || !shouldAbort(err)) throw err;
    onAbort?.(err);
    await abort();
  }
}

/**
 * Launch step. After the 24 h window the raise is aborted only when the contract rejected the launch (a revert in
 * simulation or on chain). A network failure is rethrown so the keeper backs off: it says nothing about whether the
 * launch would have worked, and an abort is final.
 */
export function runLaunchStep(
  calls: { launch: () => Promise<void>; abortLaunch: () => Promise<void> },
  abortIfFails: boolean,
  onAbort?: (err: unknown) => void,
): Promise<void> {
  return attemptOrAbort(calls.launch, calls.abortLaunch, abortIfFails, isRevert, onAbort);
}

/**
 * Finalize step. After `CLOSE_TIMEOUT` any failure that is not a plain RPC failure ends in `abortStalledClose`,
 * including the relayer never returning the decryption: that stall is the case the abort exists for.
 */
export function runFinalizeStep(
  calls: { finalize: () => Promise<void>; abortStalledClose: () => Promise<void> },
  abortIfFails: boolean,
  onAbort?: (err: unknown) => void,
): Promise<void> {
  return attemptOrAbort(calls.finalize, calls.abortStalledClose, abortIfFails, (e) => !isTransportError(e), onAbort);
}

/**
 * Lowest gas price the keeper will pay on BSC Testnet (0.2 gwei; the network's own price was 0.1 gwei). A public RPC
 * has been seen to estimate a fee of zero, and a transaction signed with a zero fee is accepted into the node's pool
 * but never mined, which blocks every later transaction from the same key.
 */
export const MIN_GAS_PRICE_WEI = 200_000_000n;

export function gasPriceWithFloor(rpcGasPrice: bigint): bigint {
  return rpcGasPrice > MIN_GAS_PRICE_WEI ? rpcGasPrice : MIN_GAS_PRICE_WEI;
}
