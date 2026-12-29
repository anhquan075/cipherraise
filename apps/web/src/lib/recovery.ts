export function recoveryWindow(start: bigint, delay: bigint, now: bigint, funded: boolean) {
  const abortAt = start > 0n ? start + delay : undefined;
  return { abortAt, available: funded && abortAt !== undefined && now >= abortAt };
}

/** What the pool takes, at most the hard cap, and what goes back to contributors as sealed money. */
export function splitTotal(total: bigint, hardCap: bigint) {
  const pool = total > hardCap ? hardCap : total;
  return { pool, excess: total - pool };
}

/** `sealed` is a launcher that never says which minimum was missed. `crowdFailed` is a v3.2.0 raise that did say so. */
export function refundReason(finalizedAt: bigint, total: bigint, minimum: bigint, { sealed = false, crowdFailed = false, priced = false } = {}) {
  if (crowdFailed) return "Minimum crowd not met";
  if (finalizedAt === 0n) return "Stalled close cancelled";
  if (priced && total === 0n) return "No price was filled by enough wallets";
  return total < minimum ? (sealed ? "A minimum was not met" : "Minimum missed") : "Launch cancelled";
}
