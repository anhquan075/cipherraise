// Pure logic for the evidence checks, kept apart from the chain calls so tests can reach it.

/** A piece of public chain data to search: a transaction input, a log, a storage slot. */
export interface Blob {
  where: string;
  hex: string;
}

export interface LeakFinding {
  where: string;
  label: string;
}

/** Amounts as the run saved them: label to a decimal string of base units. Never committed. */
export type AmountMap = Record<string, string>;

const MIN_SCANNABLE = 1_000_000n;
const toWord = (n: bigint): string => n.toString(16).padStart(64, "0");

/**
 * Looks for each amount as a 32-byte big-endian word, the way the EVM ABI encodes a uint, in every blob.
 * A blob is searched at byte alignment only, so a match is a whole word and not the middle of two.
 * Amounts below one whole token at 6 decimals (1,000,000 base units) are refused: a word that small is a flag,
 * a length or a count in too much data to prove anything. A full 32-byte word of a larger number is specific enough.
 */
export function scanForAmounts(blobs: Blob[], amounts: AmountMap): LeakFinding[] {
  const needles = Object.entries(amounts).map(([label, value]) => {
    const n = BigInt(value);
    if (n < MIN_SCANNABLE) throw new Error(`amount "${label}" is too small for a meaningful scan`);
    return { label, word: toWord(n) };
  });
  const findings: LeakFinding[] = [];
  for (const blob of blobs) {
    const hex = blob.hex.replace(/^0x/, "").toLowerCase();
    for (const { label, word } of needles) {
      for (let at = hex.indexOf(word); at !== -1; at = hex.indexOf(word, at + 1)) {
        if (at % 2 === 0) {
          findings.push({ where: blob.where, label });
          break;
        }
      }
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
  return Object.entries(amounts)
    .filter(([, v]) => pub.has(BigInt(v).toString()))
    .map(([label]) => label);
}

export type DecryptOutcome = "refused" | "decrypted" | "inconclusive";

// What Zama's relayer says when the access list says no: for a user decryption, and for a public one (seen live on
// BSC testnet, 19 Dec 2026; the public refusal sits in the `cause` of a generic "Public decryption failed").
const REFUSALS = [/not entitled to decrypt/i, /is not allowed for public decryption/i];

function messagesOf(error: unknown): string[] {
  const out: string[] = [];
  let node: unknown = error;
  for (let depth = 0; node && depth < 5; depth++) {
    out.push(node instanceof Error ? node.message : String(node));
    node = node instanceof Error ? (node as { cause?: unknown }).cause : undefined;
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
