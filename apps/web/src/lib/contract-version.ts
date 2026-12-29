import { hasPriceLimits } from "./price-limit.ts";

/**
 * Raises created before the current contracts keep working on chain, but they speak an older interface. The page
 * decides what to offer from the version the contract reports, so a failed read is never mistaken for an old raise.
 */

/** 3 for "v3.0.0". 0 when the text is not a version, which the callers treat as the oldest. */
export function majorVersion(version: string): number {
  const match = /^v(\d+)\./.exec(version.trim());
  return match ? Number(match[1]) : 0;
}

/**
 * From v3.3.0 (Flap) and openfour-v1.5.0 the close checks the minimum raise and the minimum crowd under encryption. A
 * raise that misses either opens a zero, never its total. The pool also stops at the hard cap and the rest goes back.
 */
export function hasSealedClose(version: string): boolean {
  if (hasPriceLimits(version)) return true;
  const match = /^(openfour-)?v(\d+)\.(\d+)\./i.exec(version.trim());
  if (!match) return false;
  const [major, minor] = [Number(match[2]), Number(match[3])];
  const [needMajor, needMinor] = match[1] ? [1, 5] : [3, 3];
  return major > needMajor || (major === needMajor && minor >= needMinor);
}

/** From v3 a launcher has the public creator share and lets a claim name its relayer. So does one with hidden price limits. */
export function hasSignedClaims(version: string): boolean {
  return hasPriceLimits(version) || majorVersion(version) >= LAUNCHER_BOUND_RELAYER_MAJOR;
}

/** The launcher added the public creator share and relayer-bound signed claims in v3. */
export const LAUNCHER_BOUND_RELAYER_MAJOR = 3;
/** The vault added relayer-bound signed claims in v2. */
export const VAULT_BOUND_RELAYER_MAJOR = 2;

export const LEGACY_SIGNED_CLAIM_NOTE =
  "This raise was created before claims could name a relayer, so a signed claim for someone else to send is not available here. Claim directly, or claim to another address you choose.";
