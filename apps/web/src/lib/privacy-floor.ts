/**
 * What an observer can work out about a raise from public chain data alone.
 *
 * The launcher publishes one number about its crowd: `contributorCount`, which counts every wallet that sent
 * the quote token to the raise, including wallets whose amount was refused (over a cap, or zero). It is
 * therefore an upper bound on the real number of contributors, never a count of them. A high number cannot
 * prove a wide crowd; a low number does prove a thin one. This module reads it that way.
 */

/**
 * Wallets that tried, from which the crowd is called wider. This is a rule of thumb, not a guarantee: with
 * five wallets the pool total is still easy to take apart if most of them belong to one party.
 */
export const PRIVACY_FLOOR_WIDER_FROM = 5;

export type FloorLevel = "empty" | "exposed" | "thin" | "wider";

export interface FloorInput {
  /** Raise state as the contract numbers it: 0 Open, 1 Closing, 2 Refunding, 3 Unwrapping, 4 Launched, 5 CheckingCrowd. */
  state: number;
  /** Wallets that sent the quote token to the raise, accepted or not. */
  contributorCount: bigint;
  /** True when the raise failed without ever publishing its total. */
  totalSealed?: boolean;
  /** True when this launcher keeps the total of every failed raise sealed, not only one that missed its crowd. */
  sealsFailures?: boolean;
  /** The raise's minimum crowd, 0 when it set none. */
  minContributors?: number;
  /** True for a raise with hidden price limits, which opens the demand at the final price and never the total. */
  priced?: boolean;
}

export interface FloorReading {
  level: FloorLevel;
  /** Rail segments to light, 0 to 3. */
  filled: 0 | 1 | 2 | 3;
  /** Short name of the level, shown beside the rail. */
  label: string;
  /** One sentence about this raise. */
  headline: string;
  /** What an observer can infer at this crowd size. */
  inference: string;
}

/** Facts that hold at every crowd size. They are about the chain, not about this raise. */
export const FLOOR_ALWAYS_PUBLIC: readonly { title: string; text: string }[] = [
  {
    title: "Wallet addresses are public",
    text: "Anyone can list the wallets that sent to this raise, because every attempt emits a Contributed event. Encryption hides how much each one put in, not who it is.",
  },
  {
    title: "The step before sending is public",
    text: "Wrapping the quote token into its confidential form is an ordinary token transfer, so the amount wrapped shows on the token's Transfer event. A wallet that wraps exactly what it then contributes lets an observer guess the amount. Wrap a larger balance, or wrap earlier.",
  },
  {
    title: "The count includes refused attempts",
    text: "A wallet whose amount was refused for being over a cap, or zero, still counts. The number of real contributors can be lower than the number shown.",
  },
];

const SEALED_TOTAL = "The raise failed, so the pool total stayed sealed. Wallet addresses are public.";

export function readPrivacyFloor({ state, contributorCount, totalSealed = false, sealsFailures = false, minContributors = 0, priced = false }: FloorInput): FloorReading {
  const revealed = state >= 2 && state <= 4;
  const figure = priced ? "demand at the final price" : "pool total";
  const total = revealed ? `the published ${figure}`
    : `the ${figure}, which is published ${sealsFailures ? "if the raise succeeds" : "when the raise closes"},`;
  const n = Number(contributorCount);

  // The count is an upper bound, so a raise short of its minimum here would keep its total sealed if it closed now.
  if (state === 0 && minContributors > 1 && n < minContributors) {
    return {
      level: n === 0 ? "empty" : "thin",
      filled: n === 0 ? 0 : 1,
      label: n === 0 ? "Not started" : "Thin",
      headline: n === 0 ? "No wallet has sent anything yet." : n === 1 ? "One wallet has tried." : `${n} wallets have tried.`,
      inference: `If fewer than ${minContributors} wallets count at the deadline, the ${figure} stays sealed and every wallet can claim a refund.`,
    };
  }

  if (n === 0) {
    return {
      level: "empty",
      filled: 0,
      label: "Not started",
      headline: "No wallet has sent anything yet.",
      inference: `If only one deposit counts, ${total} reveals that amount. With two, each wallet can infer the other amount.`,
    };
  }

  if (n === 1) {
    return {
      level: "exposed",
      filled: 1,
      label: "Exposed",
      headline: "One wallet has tried.",
      inference: totalSealed ? SEALED_TOTAL : `If that wallet's amount was accepted, ${total} is its amount. Nothing is left to hide.`,
    };
  }

  if (n < PRIVACY_FLOOR_WIDER_FROM) {
    return {
      level: "thin",
      filled: 2,
      label: "Thin",
      headline: `${n} wallets have tried.`,
      inference: totalSealed ? SEALED_TOTAL : `Anyone who controls all but one of these wallets can subtract their own amounts from ${total} and read the last one.`,
    };
  }

  return {
    level: "wider",
    filled: 3,
    label: "Wider",
    headline: `${n} wallets have tried.`,
    inference: totalSealed ? SEALED_TOTAL : `The count includes refused attempts and several wallets may belong to one person. Anyone who knows all but one deposit can infer the last from ${total.replace(/,$/, "")}.`,
  };
}
