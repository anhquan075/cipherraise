import type { Address } from "viem";
import { RaiseState } from "../supabase/functions/_shared/keeper-decision.ts";

export type AbortCall = "abortLaunch" | "abortStalledClose";

const RULES = {
  abortLaunch: { since: "finalizedAt", delay: "ABORT_LAUNCH_DELAY", state: "Unwrapping", missing: "has not been revealed" },
  abortStalledClose: { since: "closedAt", delay: "CLOSE_TIMEOUT", state: "Closing", missing: "has not closed" },
} as const;

/**
 * What an abort needs, read from the raise. The current deployment record is the wrong place to look: an older raise
 * pays its refund in the wrapped token of its own version.
 */
export async function readAbortTarget(
  read: (address: Address, functionName: string) => Promise<unknown>,
  raise: Address,
  call: AbortCall,
) {
  const rule = RULES[call];
  const [quote, state, since, delay] = await Promise.all(["cQuote", "state", rule.since, rule.delay].map((f) => read(raise, f)));
  if (BigInt(since as bigint) === 0n) throw new Error(`raise ${raise} ${rule.missing}`);
  return { quote: quote as Address, state: Number(state), opens: BigInt(since as bigint) + BigInt(delay as bigint) };
}

/** The next step. A raise already in Refunding means an earlier run stopped between the abort and the refund. */
export function abortStep(call: AbortCall, target: { state: number; opens: bigint }, now: bigint, refunded: boolean) {
  if (refunded) throw new Error("this wallet has already refunded; nothing left to check");
  if (target.state === RaiseState.Refunding) return "refund";
  const expected = RULES[call].state;
  if (target.state !== RaiseState[expected]) throw new Error(`raise is in state ${target.state}, expected ${expected}`);
  return now < target.opens ? "wait" : "abort";
}
