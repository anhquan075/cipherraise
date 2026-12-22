import { formatUnits, parseUnits } from "viem";

/**
 * Wrapping is public, so an unusual wrap amount can give a deposit away. The app suggests the same amount to every
 * wallet in a raise: the wallet cap, which no accepted deposit can exceed. It is a suggestion, not a contract rule,
 * and it only helps as far as other wallets follow it.
 */
export function standardWrap({ walletCap, hardCap }: { walletCap: bigint; hardCap: bigint }): string {
  return formatUnits(walletCap < hardCap ? walletCap : hardCap, 6);
}

/** A starting contribution below the wrap: the usual default if it fits, otherwise half of the wrap. */
export function firstContribution(preferred: string, wrap: string): string {
  const cap = parseUnits(wrap, 6);
  if (parseUnits(preferred, 6) < cap) return preferred;
  return formatUnits(cap > 1n ? cap / 2n : cap, 6);
}

/**
 * A starting contribution for a raise with a minimum crowd. The usual small default would not count toward the crowd,
 * so this starts between an even share of the minimum raise and 90% of the wallet limit. It is random for each visitor:
 * one shared default would tell an observer what most wallets put in.
 */
export function crowdContribution(
  { minRaise, minContributors, walletCap }: { minRaise: bigint; minContributors: number; walletCap: bigint },
  random: () => number = Math.random,
): string {
  const crowd = BigInt(minContributors);
  const unit = 1_000_000n;
  const low = (minRaise + crowd * unit - 1n) / (crowd * unit);
  const high = (walletCap * 9n) / (10n * unit);
  if (high <= low) return firstContribution(formatUnits(walletCap, 6), formatUnits(walletCap, 6));
  return (low + BigInt(Math.floor(random() * Number(high - low + 1n)))).toString();
}
