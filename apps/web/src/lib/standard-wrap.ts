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
