import { isAddress, maxUint64 } from "viem";

/** Limits enforced by ConfidentialCrowdLauncher.initialize; keeping them here lets the form say so before a transaction is sent. */
export const MIN_SALE_SECONDS = 60;
export const MAX_SALE_SECONDS = 30 * 24 * 60 * 60;
/** Creator tranche limits, as enforced by `initialize`: up to 20% of the distributed supply, vesting over 30 days to 4 years. */
export const MAX_CREATOR_BPS = 2_000;
export const MIN_VESTING_SECONDS = 30 * 24 * 60 * 60;
export const MAX_VESTING_SECONDS = 4 * 365 * 24 * 60 * 60;
const MAX_NAME_BYTES = 64;
const MAX_SYMBOL_BYTES = 32;

const AMOUNT = /^\d+(\.\d{1,6})?$/;
const SALT = /^0x[0-9a-fA-F]{64}$/;

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** "1600.5" becomes 1600500000n, the 6-decimal units the launcher stores. Null when it is not a valid amount. */
function toMicroUnits(text: string): bigint | null {
  const t = text.trim();
  if (!AMOUNT.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
}

/**
 * A warning, not an error: a wallet limit above half the hard cap. Within one wallet limit of the hard cap, a refused
 * probe tells a contributor how much room is left, and so the running total (docs/limits.md). The more of the raise sits
 * inside that range, the more it reveals. Half is guidance, never a guarantee; a limit equal to the cap is the widest case.
 */
export function walletLimitWarning(form: Record<string, string>): string | null {
  const max = toMicroUnits((form.hardCap ?? "").trim());
  const wallet = toMicroUnits((form.walletCap ?? "").trim());
  if (max === null || wallet === null || max === 0n || wallet === 0n || wallet > max) return null;
  if (wallet * 2n <= max) return null;
  return wallet === max
    ? "The wallet limit equals the maximum raise. A wallet that can fill the whole raise can learn the running total from whether its contribution is accepted. A limit well below the maximum keeps most of the raise out of that range."
    : "The wallet limit is more than half the maximum raise. Near the maximum, a wallet can learn the running total from whether its contribution is accepted. A lower limit keeps more of the raise out of that range.";
}

/** Returns a message for every field the launcher would reject, keyed by field name. Fields that are fine are absent. */
export function validateRaiseForm(form: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  const get = (key: string) => (form[key] ?? "").trim();

  const name = get("name");
  if (!name) errors.name = "Enter a token name.";
  else if (byteLength(name) > MAX_NAME_BYTES) errors.name = `Keep the name to ${MAX_NAME_BYTES} characters or fewer.`;

  const symbol = get("symbol");
  if (!symbol) errors.symbol = "Enter a token symbol.";
  else if (byteLength(symbol) > MAX_SYMBOL_BYTES) errors.symbol = `Keep the symbol to ${MAX_SYMBOL_BYTES} characters or fewer.`;

  const salt = get("salt");
  if (!salt) errors.salt = "A salt is required. Press “Mine 0x7777 salt” to create one.";
  else if (!SALT.test(salt)) errors.salt = "A salt is 0x followed by 64 hex characters.";
  else if (/^0x0+$/.test(salt)) errors.salt = "The salt cannot be all zeros.";

  const min = toMicroUnits(get("minRaise"));
  const max = toMicroUnits(get("hardCap"));
  const wallet = toMicroUnits(get("walletCap"));
  const amountMessage = "Enter a number above 0, with up to 6 decimals.";
  if (min === null || min === 0n) errors.minRaise = amountMessage;
  if (max === null || max === 0n) errors.hardCap = amountMessage;
  if (wallet === null || wallet === 0n) errors.walletCap = amountMessage;
  for (const [key, amount] of Object.entries({ minRaise: min, hardCap: max, walletCap: wallet })) {
    if (amount !== null && amount > maxUint64) errors[key] = "The contract supports up to 18446744073709.551615.";
  }
  if (!errors.minRaise && !errors.hardCap && max! < min!) errors.hardCap = "The maximum raise must be at least the minimum raise.";
  if (!errors.walletCap && !errors.hardCap && wallet! > max!) errors.walletCap = "The per-wallet limit cannot be above the maximum raise.";

  const duration = get("saleDuration");
  const seconds = /^\d+$/.test(duration) ? Number(duration) : NaN;
  if (!(seconds >= MIN_SALE_SECONDS && seconds <= MAX_SALE_SECONDS)) {
    errors.saleDuration = `Enter whole seconds between ${MIN_SALE_SECONDS} (1 minute) and ${MAX_SALE_SECONDS.toLocaleString("en-US")} (30 days).`;
  }

  // An empty field means none. A share needs a schedule, and a schedule needs a share, as `initialize` requires.
  const shareText = get("creatorBps") || "0";
  const scheduleText = get("vestingDuration") || "0";
  const share = /^\d+$/.test(shareText) ? Number(shareText) : NaN;
  const schedule = /^\d+$/.test(scheduleText) ? Number(scheduleText) : NaN;
  if (Number.isNaN(share) || share > MAX_CREATOR_BPS) {
    errors.creatorBps = `Enter a whole number of basis points from 0 to ${MAX_CREATOR_BPS} (${MAX_CREATOR_BPS / 100}% at most). 0 means no creator share.`;
  } else if (share === 0 && schedule !== 0) {
    errors.vestingDuration = "A vesting period needs a creator share above 0. Set both to 0 for no creator share.";
  } else if (share > 0 && !(schedule >= MIN_VESTING_SECONDS && schedule <= MAX_VESTING_SECONDS)) {
    errors.vestingDuration = `Enter whole seconds between ${MIN_VESTING_SECONDS.toLocaleString("en-US")} (30 days) and ${MAX_VESTING_SECONDS.toLocaleString("en-US")} (4 years).`;
  } else if (Number.isNaN(schedule)) {
    errors.vestingDuration = "Enter whole seconds, or 0 for none.";
  }

  const minContribText = get("minContributors") || "0";
  const minContrib = /^\d+$/.test(minContribText) ? Number(minContribText) : NaN;
  if (Number.isNaN(minContrib) || minContrib === 1 || minContrib > 65535) {
    errors.minContributors = "Enter 0 (disabled) or a whole number of at least 2 contributors.";
  } else if (minContrib > 1 && !errors.walletCap && !errors.hardCap && wallet! * BigInt(minContrib - 1) >= max!) {
    errors.minContributors = "With this minimum crowd, (minContributors - 1) × wallet limit must be below the maximum raise.";
  }

  if (!isAddress(get("quoteAdapter"))) errors.quoteAdapter = "Enter a valid contract address.";
  for (const key of ["vaultFactory", "auditor"]) {
    if (get(key) && !isAddress(get(key))) errors[key] = "Enter a valid address, or leave it empty.";
  }
  return errors;
}

/** 300 becomes "5 minutes", 5400 becomes "1 hour 30 minutes". */
export function formatDuration(totalSeconds: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [
    days && unit(days, "day"),
    hours && unit(hours, "hour"),
    minutes && unit(minutes, "minute"),
    seconds && !days && !hours && unit(seconds, "second"),
  ].filter(Boolean);
  return parts.join(" ") || "0 seconds";
}
