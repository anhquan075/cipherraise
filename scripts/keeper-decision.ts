// Pure decision logic for the CipherRaise keeper: given a snapshot of one launcher, say which
// permissionless call (if any) moves it forward. No chain access here, so it can be unit tested.

/** Mirrors `ConfidentialCrowdLauncher.RaiseState`. */
export const RaiseState = {
  Open: 0,
  Closing: 1,
  Refunding: 2,
  Unwrapping: 3,
  Launched: 4,
} as const;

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

/**
 * A transaction hash only proves the transaction was mined. When the contract reverted it, treat that as a
 * failure so callers (and the abort branches) see it instead of logging a success.
 */
export function assertReceiptSucceeded(receipt: { status: string }, label: string, hash: string): void {
  if (receipt.status !== "success") {
    throw new Error(`${label} reverted on chain (tx=${hash})`);
  }
}
