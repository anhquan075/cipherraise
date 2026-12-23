import { MEASURED_FLOOR_MICRO } from "../apps/web/src/lib/creation-floor.ts";
import { isRevert, RaiseState } from "../supabase/functions/_shared/keeper-decision.ts";

/** Keep the total well below the estimated floor. A simulation still has to confirm a revert. */
export function abortBudget(enabled: boolean, multiplierBps: number, wallets: number) {
  const bps = enabled ? multiplierBps : 10_000;
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new Error("invalid Portal multiplier");
  const floor = Number((MEASURED_FLOOR_MICRO * BigInt(bps)) / 10_000n / 1_000_000n);
  const low = Math.floor(floor / 4);
  const high = Math.floor(floor / 2);
  if (Math.ceil(low / wallets) + 1 >= Math.floor(high / wallets)) {
    throw new Error("Flap floor too low for distinct scannable contributions; use the fork test instead");
  }
  return { low, high };
}

export async function prepareAbort(
  state: number,
  recorded: "sent" | "ok" | "failed" | undefined,
  timing: { finalizedAt: bigint; delay: bigint; now: bigint },
  simulate: () => Promise<unknown>,
) {
  if (state === RaiseState.Refunding) {
    if (recorded === "sent" || recorded === "ok") return { action: "resume" } as const;
    throw new Error("already refunding without a recorded abort; check chain activity before resuming");
  }
  if (state !== RaiseState.Unwrapping || timing.finalizedAt === 0n || timing.delay <= 0n) {
    throw new Error("expected a finalized, unlaunched raise and a positive abort delay");
  }
  try {
    await simulate();
  } catch (error) {
    if (!isRevert(error)) throw error;
    const opens = timing.finalizedAt + timing.delay;
    return { action: timing.now < opens ? "wait" : "abort", opens } as const;
  }
  throw new Error("launch simulation succeeded; not evidence of a failed launch. Resolve this raise manually.");
}
