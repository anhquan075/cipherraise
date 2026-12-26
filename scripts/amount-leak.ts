// Pure logic for the evidence checks, kept apart from the chain calls so tests can reach it.

/** A piece of public chain data to search: a transaction input, a log, a storage slot. */
export interface Blob {
  where: string;
  hex: string;
  /**
   * True for a storage slot. The EVM packs small fields together, so an amount held as a uint64 or uint128 can sit
   * next to other fields and not fill the slot. Packed blobs are also searched for the 8- and 16-byte forms.
   */
  packed?: boolean;
}

export interface LeakFinding {
  where: string;
  label: string;
}

/** Amounts as the run saved them: label to a decimal string of base units. Never committed. */
export type AmountMap = Record<string, string>;

export function flattenAmounts(file: { contributions?: AmountMap; shares?: AmountMap; dividends?: AmountMap; totals?: AmountMap }): AmountMap {
  const out: AmountMap = {};
  for (const [kind, group] of Object.entries({ contribution: file.contributions, share: file.shares, dividend: file.dividends, total: file.totals })) {
    for (const [label, value] of Object.entries(group ?? {})) out[`${kind}:${label}`] = value;
  }
  return out;
}

const MIN_SCANNABLE = 1_000_000n;
const toWord = (n: bigint, hexDigits = 64): string => n.toString(16).padStart(hexDigits, "0");

/** Parses the saved amounts. A bad value is reported by label only: the value itself must never reach an error message. */
export function parseAmounts(amounts: AmountMap): Array<{ label: string; value: bigint }> {
  return Object.entries(amounts).map(([label, raw]) => {
    if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
      throw new Error(`amount "${label}" must be a string of digits (base units, no decimal point or separator)`);
    }
    const value = BigInt(raw);
    if (value < MIN_SCANNABLE) throw new Error(`amount "${label}" is too small for a meaningful scan`);
    return { label, value };
  });
}

/**
 * Looks for each amount as a 32-byte big-endian word, the way the EVM ABI encodes a uint, in every blob. The match is
 * made at any byte offset, so a word that straddles two others is found too: a miss is the worse error here.
 * A storage slot is also searched for the amount as a packed 8-byte and 16-byte integer, at every aligned offset.
 * Amounts below one whole token at 6 decimals (1,000,000 base units) are refused: a word that small is a flag,
 * a length or a count in too much data to prove anything. A full word of a larger number is specific enough.
 */
export function scanForAmounts(blobs: Blob[], amounts: AmountMap): LeakFinding[] {
  const needles = parseAmounts(amounts);
  const findings: LeakFinding[] = [];
  const atByte = (hex: string, needle: string): boolean => {
    for (let at = hex.indexOf(needle); at !== -1; at = hex.indexOf(needle, at + 1)) if (at % 2 === 0) return true;
    return false;
  };
  const packedHit = (hex: string, needle: string, width: number): boolean => {
    for (let at = 0; at + width <= hex.length; at += width) if (hex.slice(at, at + width) === needle) return true;
    return false;
  };
  for (const blob of blobs) {
    const hex = blob.hex.replace(/^0x/, "").toLowerCase();
    for (const { label, value } of needles) {
      const hit =
        atByte(hex, toWord(value)) ||
        (blob.packed === true &&
          // Storage words are 64 hex digits. 16 hex digits is a uint64, 32 is a uint128.
          (packedHit(hex.padStart(64, "0"), toWord(value, 16), 16) || packedHit(hex.padStart(64, "0"), toWord(value, 32), 32)));
      if (hit) findings.push({ where: blob.where, label });
    }
  }
  return findings;
}

/**
 * The check proves nothing if a private amount is also a public value (the revealed total, a wrap amount):
 * the scan would find it and call it a leak, or the author would excuse it. Each wallet must wrap a different amount.
 */
export function ambiguousAmounts(amounts: AmountMap, publicValues: bigint[]): string[] {
  const pub = new Set(publicValues.map((v) => v.toString()));
  return parseAmounts(amounts)
    .filter(({ value }) => pub.has(value.toString()))
    .map(({ label }) => label);
}

export type DecryptOutcome = "refused" | "decrypted" | "inconclusive";

// What Zama's relayer says when the access list says no: for a user decryption, for a public one (seen live on BSC
// testnet, 19 Dec 2026; the public refusal sits in the `cause` of a generic "Public decryption failed"), and for a
// wallet reading on someone else's behalf (26 Dec 2026).
const REFUSALS = [/not entitled to decrypt/i, /is not allowed for public decryption/i, /not_allowed_on_host_acl/];

function messagesOf(error: unknown, depth = 0): string[] {
  if (error === undefined || error === null || depth > 5) return [];
  const out = [error instanceof Error ? error.message : String(error)];
  if (error instanceof Error) {
    const withMore = error as { cause?: unknown; errors?: unknown[] };
    out.push(...messagesOf(withMore.cause, depth + 1));
    for (const inner of withMore.errors ?? []) out.push(...messagesOf(inner, depth + 1));
  }
  return out;
}

/**
 * A refused decrypt counts only when some link of the error chain is the access-control refusal. A timeout, a rate
 * limit or a relayer outage is "inconclusive" and must fail the check, otherwise an outage would read as proof.
 */
export function classifyDecrypt(result: { ok: true } | { ok: false; error: unknown }): DecryptOutcome {
  if (result.ok) return "decrypted";
  return messagesOf(result.error).some((m) => REFUSALS.some((r) => r.test(m))) ? "refused" : "inconclusive";
}
