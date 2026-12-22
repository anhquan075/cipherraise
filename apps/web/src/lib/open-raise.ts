import type { Address } from "viem";
import record from "../data/open-raise.json" with { type: "json" };

/** The raise visitors can join. `scripts/open-raise.ts` creates it and writes the record. */
export const openRaise = {
  address: record.launcher as Address,
  name: record.name,
  symbol: record.symbol,
  version: record.version,
  minRaise: BigInt(record.minRaise),
  minContributors: record.minContributors,
  /** Sale deadline in Unix seconds, read from the contract after creation. */
  closesAt: record.closesAt,
};

/** Earlier open raises that nobody had joined. vercel.json forwards their links to the current one. */
export const replacedOpenRaises = record.replaces as Address[];

export function acceptsContributions(nowMs = Date.now()) {
  return nowMs < openRaise.closesAt * 1000;
}

export const openRaiseClosing = new Date(openRaise.closesAt * 1000)
  .toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The open raise first, then the newest raises found on chain, without repeating it. */
export function raisesToLoad(found: Address[], limit = 6): Address[] {
  const pinned = openRaise.address.toLowerCase();
  return [openRaise.address, ...found.filter((address) => address.toLowerCase() !== pinned)].slice(0, limit);
}
