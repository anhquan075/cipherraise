export type ErrorKind = "rejected" | "funds" | "not-contract" | "network" | "revert" | "zama-wait" | "other";

/** viem errors carry a one-line `shortMessage`; the full `message` adds docs links and version numbers. */
function rawMessage(err: unknown): { short: string; full: string } {
  if (err && typeof err === "object") {
    const e = err as { shortMessage?: unknown; message?: unknown };
    const full = typeof e.message === "string" ? e.message : "";
    const short = typeof e.shortMessage === "string" ? e.shortMessage : full.split("\n")[0] ?? "";
    return { short, full };
  }
  const text = typeof err === "string" ? err : "";
  return { short: text, full: text };
}

/** Sorts a thrown value into the few cases a person can act on differently. */
export function classifyError(err: unknown): ErrorKind {
  const { short, full } = rawMessage(err);
  const text = `${short}\n${full}`.toLowerCase();
  const code = (err as { code?: unknown } | null)?.code;

  if (code === 4001 || /user rejected|user denied|rejected the request|denied transaction|request rejected|cancelled|canceled/.test(text)) {
    return "rejected";
  }
  if (/insufficient funds|exceeds the balance|insufficient balance for transfer/.test(text)) return "funds";
  if (/returned no data|is not a contract|contract does not have the function/.test(text)) return "not-contract";
  if (/ciphertext not ready|readiness_check_timed_out/.test(text)) return "zama-wait";
  if (/failed to fetch|fetch failed|http request failed|timed out|timeout|network request|networkerror|econnreset|socket|offline/.test(text)) {
    return "network";
  }
  if (/revert/.test(text)) return "revert";
  return "other";
}

/** Pulls the contract's own reason out of a viem revert message, if it gave one. */
function revertReason(short: string): string | null {
  const match = short.match(/reverted with the following reason:\s*(.+)$/i) ?? short.match(/reverted with reason string '(.+?)'/i);
  const reason = match?.[1]?.trim();
  return reason ? reason.replace(/\.$/, "") : null;
}

function clip(text: string, max = 140): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1).trimEnd()}…` : oneLine;
}

/**
 * Turns whatever a wallet, RPC or contract call threw into a sentence a person can act on.
 * `fallback` names the action that failed ("Wrap failed") and leads the message when nothing more specific applies.
 */
export function describeError(err: unknown, fallback: string): string {
  const { short } = rawMessage(err);
  switch (classifyError(err)) {
    case "rejected":
      return "You cancelled the request in your wallet. Nothing was sent.";
    case "funds":
      return "Your wallet does not have enough testnet BNB to pay the network fee. Add some and try again.";
    case "not-contract":
      return "This address is not a CipherRaise contract on BSC Testnet. Check the address and try again.";
    case "network":
      return "Could not reach BSC Testnet. Check your connection and try again.";
    case "zama-wait":
      return "Zama's testnet service has not opened this value yet. Nothing was lost. Try again in a few minutes.";
    case "revert": {
      const reason = revertReason(short);
      return reason ? `${fallback}. The contract said: ${reason}.` : `${fallback}. The contract rejected the transaction.`;
    }
    default:
      return short ? `${fallback}. ${clip(short)}` : `${fallback}.`;
  }
}
