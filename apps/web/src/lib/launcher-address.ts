import { isAddress, type Address } from "viem";

/** An address inside longer text, but never the first 40 digits of a longer hex string such as a transaction hash. */
const ADDRESS_IN_TEXT = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/;
const HEX_ONLY = /^0x[0-9a-fA-F]*$/;

export type LauncherInputCheck =
  | { status: "empty" }
  | { status: "valid"; address: Address }
  | { status: "invalid"; reason: string };

/**
 * Reads what someone typed or pasted into the header search.
 * Accepts a bare address or any text (a BscScan link, a sentence) that contains exactly one address,
 * and explains the specific way an input is wrong instead of failing silently.
 */
export function checkLauncherInput(raw: string): LauncherInputCheck {
  const text = raw.trim();
  if (!text) return { status: "empty" };

  const embedded = text.match(ADDRESS_IN_TEXT)?.[0];
  const candidate = embedded ?? text;
  if (isAddress(candidate)) return { status: "valid", address: candidate };

  if (embedded) {
    return {
      status: "invalid",
      reason: "This address fails its capitalisation check. Paste it again, or use all lowercase.",
    };
  }
  if (HEX_ONLY.test(text)) {
    const digits = text.length - 2;
    return {
      status: "invalid",
      reason: `An address has 40 characters after 0x. This one has ${digits}.`,
    };
  }
  return {
    status: "invalid",
    reason: "That is not an address. Paste a launcher address, or a BscScan link that contains one.",
  };
}
