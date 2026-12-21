export function recoveryWindow(start: bigint, delay: bigint, now: bigint, funded: boolean) {
  const abortAt = start > 0n ? start + delay : undefined;
  return { abortAt, available: funded && abortAt !== undefined && now >= abortAt };
}

export function refundReason(finalizedAt: bigint, total: bigint, minimum: bigint, crowdFailed = false) {
  if (crowdFailed) return "Minimum crowd not met";
  if (finalizedAt === 0n) return "Stalled close cancelled";
  return total < minimum ? "Minimum missed" : "Launch cancelled";
}
