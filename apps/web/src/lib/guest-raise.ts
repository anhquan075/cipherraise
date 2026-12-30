import { parseAbi, type Address } from "viem";
import record from "../data/guest-raise.json" with { type: "json" };

export interface GuestContract {
  address: Address;
  /** Our two accounts, which join every guest raise it makes. */
  fillers: [Address, Address];
  /** Its raises have hidden price limits, and it can trade the token once after the launch. */
  priced: boolean;
}

/** The contract behind the guest raise page. `scripts/guest-raise.ts` deploys it and writes the record. */
export const guestRaise = record as unknown as GuestContract;
const contracts = [guestRaise, ...(record.previous as unknown as GuestContract[])];

/** The terms of a guest raise, from GuestPriceRaise.sol and, before it, GuestRaise.sol. */
export const guestTerms = (priced: boolean) => priced
  ? { saleSeconds: 90, minRaise: 2_000_000_000n, hardCap: 5_500_000_000n, walletCap: 2_000_000_000n, creatorBps: 0 }
  : { saleSeconds: 240, minRaise: 2_000_000_000n, hardCap: 5_000_000_000n, walletCap: 1_500_000_000n, creatorBps: 0 };

export const GUEST_RAISE_ABI = parseAbi([
  "event GuestRaiseStarted(address indexed guest, address indexed raise)",
  "function start(bytes32 salt) payable returns (address raise)",
  "function guestOf(address raise) view returns (address)",
  "function paidFor(uint256 day, address guest) view returns (uint256)",
  "function paidOn(uint256 day) view returns (uint256)",
  "function PAID_PER_WALLET() view returns (uint256)",
  "function dailyLimit() view returns (uint256)",
  "function traded(address raise) view returns (bool)",
  "function trade(address raise)",
  "error WalletLimit()",
  "error DailyLimit()",
  "error Empty()",
  "error WrongFee(uint256 fee)",
  "error NotLaunched()",
  "error AlreadyTraded()",
]);

/** Starting costs about 3.5M gas, or 6.5M with hidden limits, where each of our wallets joins eight price levels. */
export const START_GAS = guestRaise.priced ? 8_000_000n : 4_500_000n;
/** Gas for every step of a guest raise, from the start to the dividend, at 0.1 gwei. Our faucet gives 0.002. */
export const GUEST_GAS = guestRaise.priced ? 1_500_000_000_000_000n : 1_000_000_000_000_000n;
/** What a wallet must hold on top of the fee when it pays the fee itself, at 0.2 gwei. */
const START_COST = START_GAS * 200_000_000n;

/** The guest contract that created a raise, if one of ours did. */
export const guestContractOf = (creator: Address) => contracts.find(({ address }) => address.toLowerCase() === creator.toLowerCase());

export type StartLimit = "wallet" | "daily" | "empty";
export type StartOption = { kind: "free" } | { kind: "pay" | "closed"; why: StartLimit };

/** Whether the contract pays Flap's fee for this visitor, the visitor could, or nobody can. */
export function startOption(r: {
  paidForWallet: bigint; perWallet: bigint; paidToday: bigint; dailyLimit: bigint; funds: bigint; fee: bigint; walletBalance: bigint;
}): StartOption {
  const why: StartLimit | null = r.paidForWallet >= r.perWallet ? "wallet" : r.paidToday >= r.dailyLimit ? "daily" : r.funds < r.fee ? "empty" : null;
  if (!why) return { kind: "free" };
  return { kind: r.walletBalance >= r.fee + START_COST ? "pay" : "closed", why };
}

export type GuestStep = "send" | "wait" | "launch" | "slow" | "claim" | "done" | "refund" | "missed" | "over";

/** Our keeper settles a guest raise in one to two minutes. After this many seconds something is holding it up. */
const SLOW_AFTER_SECONDS = 300;

/** The one thing a visitor does, or waits for, in their raise. `secondsLate` counts from the end of the sale. */
export function guestGuide({ state, secondsLeft, secondsLate = 0, contributed, claimed, priced = false }: {
  state: number; secondsLeft: number; secondsLate?: number; contributed: boolean; claimed: boolean; priced?: boolean;
}): { step: GuestStep; text: string } {
  if (state === 2 && contributed) return { step: "refund", text: "The raise missed a minimum, so its total stays sealed. Claim your refund." };
  if (state === 4) {
    if (!contributed) return { step: "over", text: "This raise has launched on Flap." };
    return claimed
      ? { step: "done", text: priced ? "You claimed. Only your wallet can read what it got." : "You claimed your share. Only your wallet can read how much it is." }
      : { step: "claim", text: priced ? "The token launched on Flap. One claim brings your tokens or your money back." : "The token launched on Flap. Claim your share." };
  }
  if (state === 0 && secondsLeft > 0) {
    return contributed
      ? { step: "wait", text: "Your encrypted amount is in. The raise closes when the time is up." }
      : { step: "send", text: "Two of the three places are filled. Contribute before the time is up." };
  }
  if (!contributed) return { step: "missed", text: "The sale ended before you sent an amount. You can start another raise." };
  if (secondsLate >= SLOW_AFTER_SECONDS) {
    // Only the steps after closing need Zama to open a value.
    const cause = state === 0 ? "This is taking longer than usual." : "Zama's testnet service seems slow, so this is taking longer than usual.";
    return { step: "slow", text: `${cause} Our keeper keeps trying. You can close this page and come back later.` };
  }
  return { step: "launch", text: "Our keeper is closing the raise and launching the token on Flap. This takes one to two minutes." };
}
