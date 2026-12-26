import { isAddress, isAddressEqual, zeroAddress, type Address } from "viem";

export const SHARE_DAYS = [1, 7, 30] as const;
export type ShareDays = (typeof SHARE_DAYS)[number];

export type ShareStatus =
  | { kind: "none" }
  | { kind: "ended"; until: Date }
  /** `until` is null when the share has no end date. This site always sets one, but another app may not. */
  | { kind: "active"; until: Date | null };

/** Zama's contract reads this address as "every contract", so it cannot stand for a person. */
const EVERY_CONTRACT = `0x${"f".repeat(40)}`;
/** The last second a JavaScript date can hold. */
const LAST_DATE = 8_640_000_000_000n;

/** Why `owner` cannot let `viewer` read their amount on this raise, or null when they can. */
export function shareProblem({ viewer, owner, launcher, auditor }: {
  viewer: string; owner: Address; launcher: Address; auditor: Address;
}): string | null {
  const to = viewer.trim();
  if (!isAddress(to)) return "Enter a wallet address: 0x and then 40 characters.";
  if (isAddressEqual(auditor, owner)) {
    return "You are this raise's auditor. Sharing your access would show every contributor's amount.";
  }
  if (isAddressEqual(to, owner)) return "This is your own wallet. Enter the wallet that should see your amount.";
  if (isAddressEqual(to, launcher)) return "This is the raise's address. Enter a person's wallet.";
  if (isAddressEqual(to, zeroAddress)) return "This is the empty address. Enter a person's wallet.";
  if (to.toLowerCase() === EVERY_CONTRACT) return "This address cannot be given access. Enter a person's wallet.";
  return null;
}

export function shareExpiry(now: Date, days: ShareDays): Date {
  return new Date((Math.floor(now.getTime() / 1000) + days * 86_400) * 1000);
}

/** Reads the end date Zama's contract keeps, in seconds. Zero means never shared, or stopped. */
export function shareStatus(expiry: bigint, now: Date): ShareStatus {
  if (expiry === 0n) return { kind: "none" };
  const until = expiry > LAST_DATE ? null : new Date(Number(expiry) * 1000);
  return until && until <= now ? { kind: "ended", until } : { kind: "active", until };
}

export const sharedPath = (launcher: Address, owner: Address) => `/shared/${launcher}/${owner}`;
