import { isAddress, type Address } from "viem";
import record from "../data/price-limit.json" with { type: "json" };
import { contributorUnits, pricePerMillion } from "./launch-price.ts";
import { splitTotal } from "./recovery.ts";

/**
 * Raises with hidden price limits (docs/price-limit.md). Nothing is deployed yet, so the record holds no address and the
 * site neither offers nor opens such a raise. A test build names a factory on a local chain with VITE_PRICE_FACTORY.
 */
const known = (value: string | null | undefined): Address | null => (value && isAddress(value) ? value : null);
export const PRICE_FACTORY_ADDRESS = known(import.meta.env?.VITE_PRICE_FACTORY ?? record.launcherFactory);
export const PRICE_VAULT_FACTORY_ADDRESS = known(import.meta.env?.VITE_PRICE_VAULT_FACTORY ?? record.vaultFactory);
/** The block the factory was deployed at, where a search for its raises starts. */
export const PRICE_FACTORY_BLOCK: number | null = record.blockNumber;
export const PRICE_VERSION = record.version;

/** The launcher that asks each wallet for a hidden highest price reports a version like "price-v0.1.0". */
export function hasPriceLimits(version: string): boolean {
  return /^price-v\d+\./.test(version.trim());
}

/** As `LEVELS` in the contract. The last level accepts any price the raise can end at. */
export const PRICE_LEVELS = 8;
export const PRICE_LEVEL_LIST = Array.from({ length: PRICE_LEVELS }, (_, level) => level);

type Caps = { minRaise: bigint; hardCap: bigint };

/** What enters the pool when `level` sets the price: even steps from the minimum to the maximum, rounded down as on chain. */
export function poolAtLevel({ minRaise, hardCap }: Caps, level: number): bigint {
  return minRaise + ((hardCap - minRaise) * BigInt(level)) / BigInt(PRICE_LEVELS - 1);
}

/** Quote a contributor pays for one million tokens when `level` sets the price, in 6-decimal units. */
export function priceAtLevel(raise: Caps & { creatorBps: number }, level: number): bigint {
  return pricePerMillion(poolAtLevel(raise, level), contributorUnits(raise.creatorBps));
}

/** Short enough for a button: four decimals from 1 up, all six below it. */
export function formatPrice(units: bigint): string {
  const shown = units >= 1_000_000n ? ((units + 50n) / 100n) * 100n : units;
  const fraction = (shown % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${(shown / 1_000_000n).toLocaleString("en-US")}${fraction && `.${fraction}`}`;
}

/** What a wallet's stored maximum means. The contract takes any number and reads one above the last level as any price. */
export const levelOf = (stored: bigint) => Number(stored < BigInt(PRICE_LEVELS) ? stored : BigInt(PRICE_LEVELS - 1));

type Settled = Caps & { revealedTotal: bigint; priced: boolean; clearingLevel: number };

/** What the pool takes of the published total, and what goes back to the wallets that bought. */
export function splitRaise(raise: Settled) {
  if (!raise.priced) return splitTotal(raise.revealedTotal, raise.hardCap);
  const pool = raise.revealedTotal === 0n ? 0n : poolAtLevel(raise, raise.clearingLevel);
  return { pool, excess: raise.revealedTotal - pool };
}

/** What `claim` pays a wallet, worked out in the browser from its own decrypted amount and highest price. */
export function priceOutcome(
  raise: Settled & { reservedUnits: bigint; creatorBps: number },
  mine: { amount: bigint; level: number },
): { bought: boolean; tokens: bigint; back: bigint } {
  if (raise.revealedTotal === 0n || mine.level < raise.clearingLevel) return { bought: false, tokens: 0n, back: mine.amount };
  const reserved = raise.reservedUnits || contributorUnits(raise.creatorBps);
  return {
    bought: true,
    tokens: (mine.amount * reserved) / raise.revealedTotal,
    back: (mine.amount * splitRaise(raise).excess) / raise.revealedTotal,
  };
}

/** Why an amount must not be sent, or null. A refused contribution comes back but uses up the wallet's only try. */
export function contributionProblem(
  { amount, walletCap, balance }: { amount: bigint; walletCap: bigint; balance?: bigint },
  show: (units: bigint) => string,
): string | null {
  if (amount > walletCap) return `Over the wallet limit of ${show(walletCap)}. Lower the amount.`;
  if (balance !== undefined && amount > balance) return `You have ${show(balance)} wrapped. Wrap more or lower the amount. Nothing was sent.`;
  return null;
}
