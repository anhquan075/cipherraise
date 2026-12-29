/** Tokens a Flap raise puts in the pool: half of the 1 billion supply, in 6-decimal units. */
export const POOL_UNITS = 500_000_000_000_000n;

export interface LaunchPrice {
  /** What the pool opened with, in 6-decimal quote units. Anything above the maximum raise is returned. */
  poolQuote: bigint;
  /** True when contributors paid the pool's opening price for each token. */
  samePrice: boolean;
  /** How much more contributors paid per token, in basis points. A creator share causes it. */
  premiumBps: number;
}

/** `pool` is what went in when the maximum raise did not set it, as in a raise with hidden price limits. */
export function launchPrice(raise: { revealedTotal: bigint; hardCap: bigint; reservedUnits: bigint; pool?: bigint }): LaunchPrice | null {
  const { revealedTotal, hardCap, reservedUnits, pool } = raise;
  if (revealedTotal === 0n || reservedUnits === 0n) return null;
  return {
    poolQuote: pool ?? (revealedTotal > hardCap ? hardCap : revealedTotal),
    samePrice: reservedUnits === POOL_UNITS,
    premiumBps: Number((POOL_UNITS * 10_000n) / reservedUnits - 10_000n),
  };
}

/** Tokens the contributors share: the other half of the supply, less the creator's public share of it. */
export const contributorUnits = (creatorBps: number) => (POOL_UNITS * BigInt(10_000 - creatorBps)) / 10_000n;

/** Quote paid for one million tokens, in 6-decimal units. One token costs too little to read. */
export const pricePerMillion = (quote: bigint, units: bigint) => (quote * 1_000_000_000_000n) / units;
