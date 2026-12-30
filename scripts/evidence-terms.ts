import { PRICE_LEVELS, poolAtLevel } from "../apps/web/src/lib/price-limit.ts";

export type Mode = "launch" | "refund" | "abort" | "crowd" | "crowd-miss" | "large-crowd" | "oversubscribed" | "dividends" | "price" | "price-miss";

/** The modes that run on the factory with hidden price limits. The hosted keeper settles their raises. */
export const isPriceMode = (mode: Mode) => mode === "price" || mode === "price-miss";

const TOKEN = 1_000_000n; // one token at 6 decimals

/**
 * The public terms of a recorded raise, and the range its random total is drawn from (whole tokens).
 * The crowd-miss total is above the minimum raise on purpose: the money is enough, and only the missing wallets can
 * cause the refund. The oversubscribed total is above the hard cap: the pool takes the cap and the rest goes back.
 */
export function raiseTerms(mode: Mode, wallets: number) {
  const base = { minRaise: 2_000n * TOKEN, hardCap: 3_000n * TOKEN, walletCap: 3_000n * TOKEN, minContributors: 0, low: 2_100, high: 2_900 };
  if (mode === "dividends") {
    // The site shows this run wallet by wallet, A to E: B's dividend is relayed by A, and D trades.
    if (wallets !== 5) throw new Error("dividends needs exactly 5 wallets");
    return raiseTerms("crowd", wallets);
  }
  if (mode === "crowd" || mode === "crowd-miss") {
    if (wallets < 3) throw new Error(`${mode} needs at least 3 wallets`);
    if (mode === "crowd") return { ...base, walletCap: 1_000n * TOKEN, minContributors: 3 };
    if (wallets >= 5) throw new Error("crowd-miss needs fewer than 5 wallets, its minimum crowd");
    return { ...base, hardCap: 5_000n * TOKEN, walletCap: 1_000n * TOKEN, minContributors: 5 };
  }
  if (mode === "oversubscribed") {
    if (wallets < 3) throw new Error("oversubscribed needs at least 3 wallets, its minimum crowd");
    return { ...base, walletCap: 2_000n * TOKEN, minContributors: 3, low: 3_600, high: 5_400 };
  }
  if (mode === "large-crowd") {
    if (wallets < 30) throw new Error("large-crowd needs at least 30 wallets, its minimum crowd");
    // Each wallet draws its own amount from 200 to 1,900 tokens, under the same limit as the open raise.
    return {
      minRaise: 6_000n * TOKEN, hardCap: BigInt(wallets) * 2_000n * TOKEN, walletCap: 2_000n * TOKEN, minContributors: 30,
      low: 200 * wallets, high: 1_900 * wallets,
    };
  }
  if (mode === "price" || mode === "price-miss") {
    if (wallets !== (mode === "price" ? 5 : 3)) throw new Error(`${mode} needs exactly ${mode === "price" ? 5 : 3} wallets`);
    // Eight prices, 500 apart: pools of 2,000 to 5,500. The three wallets of a miss never reach the smallest one.
    return {
      ...base, hardCap: 5_500n * TOKEN, walletCap: 1_500n * TOKEN, minContributors: 3,
      ...(mode === "price" ? { low: 2_500, high: 7_400 } : { low: 700, high: 1_500 }),
    };
  }
  return mode === "launch" ? base : { ...base, low: 500, high: 900 };
}

/** Where a raise with hidden limits settles: the highest level whose own demand fills its pool from enough wallets. */
export function clearingOf(terms: ReturnType<typeof raiseTerms>, wallets: { amount: bigint; level: number }[]) {
  const counted = terms.minRaise / BigInt(terms.minContributors * 4);
  for (let level = PRICE_LEVELS - 1; level >= 0; level--) {
    const inside = wallets.filter((w) => w.level >= level);
    const demand = inside.reduce((sum, w) => sum + w.amount, 0n);
    if (demand >= poolAtLevel(terms, level) && inside.filter((w) => w.amount >= counted).length >= terms.minContributors) return { level, demand };
  }
  return null;
}

/**
 * Amounts and highest prices for a run with hidden limits, drawn at random until they tell the story the mode is for.
 * "price": four wallets buy and one set its price too low, at a price above the lowest, with more demand than the pool
 * takes. "price-miss": no level fills. Which wallet loses is random and is never written to a committed file.
 */
export function drawPriceRun(mode: "price" | "price-miss", wallets: number, random: (max: number) => number) {
  const terms = raiseTerms(mode, wallets);
  const least = Math.floor(terms.low / wallets), most = Math.floor(terms.high / wallets);
  for (;;) {
    const drawn = Array.from({ length: wallets }, () => ({
      amount: BigInt(least + random(most - least)) * TOKEN + BigInt(random(Number(TOKEN))), level: random(PRICE_LEVELS),
    }));
    if (new Set(drawn.map((w) => w.amount)).size !== wallets) continue;
    const end = clearingOf(terms, drawn);
    if (mode === "price-miss" ? !end : end && end.level > 0 && end.demand > poolAtLevel(terms, end.level) && drawn.filter((w) => w.level < end.level).length === 1) {
      return drawn;
    }
  }
}

/**
 * The raise anyone can join, for as long as the contract allows. The wallet limit equals one press of the site's test
 * USD button, and the cap leaves room for a hundred full wallets.
 */
export const openRaiseTerms = {
  minRaise: 2_000n * TOKEN, hardCap: 200_000n * TOKEN, walletCap: 2_000n * TOKEN, minContributors: 3, saleDuration: 30 * 24 * 60 * 60,
};

/** Runs `work` for 0 to count - 1, at most `limit` at a time. After a failure it starts nothing new, waits, then throws. */
export async function forEachLimit(count: number, limit: number, work: (i: number) => Promise<void>) {
  let next = 0;
  const errors: unknown[] = [];
  await Promise.all(Array.from({ length: Math.min(limit, count) }, async () => {
    while (next < count && !errors.length) {
      await work(next++).catch((error) => errors.push(error));
    }
  }));
  if (errors.length) throw errors[0];
}
