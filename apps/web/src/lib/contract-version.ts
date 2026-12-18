/**
 * Raises created before the current contracts keep working on chain, but they speak an older interface. The page
 * decides what to offer from the version the contract reports, so a failed read is never mistaken for an old raise.
 */

/** 3 for "v3.0.0". 0 when the text is not a version, which the callers treat as the oldest. */
export function majorVersion(version: string): number {
  const match = /^v(\d+)\./.exec(version.trim());
  return match ? Number(match[1]) : 0;
}

/** The launcher added the public creator share and relayer-bound signed claims in v3. */
export const LAUNCHER_BOUND_RELAYER_MAJOR = 3;
/** The vault added relayer-bound signed claims in v2. */
export const VAULT_BOUND_RELAYER_MAJOR = 2;

export const LEGACY_SIGNED_CLAIM_NOTE =
  "This raise was created before claims could name a relayer, so a signed claim for someone else to send is not available here. Claim directly, or claim to another address you choose.";
