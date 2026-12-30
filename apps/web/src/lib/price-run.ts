import { PRICE_LEVELS, poolAtLevel } from "./price-limit.ts";

/** A raise of our own wallets with hidden limits: "price" has five and launches, "price-miss" has three and refunds. */
export type PriceRun = "price" | "price-miss";
export const PRICE_RUN_WALLETS: Record<PriceRun, number> = { price: 5, "price-miss": 3 };

const TOKEN = 1_000_000n; // one token at 6 decimals

/**
 * The public terms of a run, and the range its random total is drawn from in whole tokens. Eight prices, 500 apart: pools of
 * 2,000 to 5,500. The three wallets of a miss never reach the smallest one.
 */
export function priceRunTerms(kind: PriceRun, wallets = PRICE_RUN_WALLETS[kind]) {
  if (wallets !== PRICE_RUN_WALLETS[kind]) throw new Error(`${kind} needs exactly ${PRICE_RUN_WALLETS[kind]} wallets`);
  return {
    minRaise: 2_000n * TOKEN, hardCap: 5_500n * TOKEN, walletCap: 1_500n * TOKEN, minContributors: 3,
    ...(kind === "price" ? { low: 2_500, high: 7_400 } : { low: 700, high: 1_500 }),
  };
}

type Terms = { minRaise: bigint; hardCap: bigint; minContributors: number };

/** Where a raise with hidden limits settles: the highest level whose own demand fills its pool from enough wallets. */
export function clearingOf(terms: Terms, wallets: { amount: bigint; level: number }[]) {
  const counted = terms.minRaise / BigInt(terms.minContributors * 4);
  for (let level = PRICE_LEVELS - 1; level >= 0; level--) {
    const inside = wallets.filter((w) => w.level >= level);
    const demand = inside.reduce((sum, w) => sum + w.amount, 0n);
    if (demand >= poolAtLevel(terms, level) && inside.filter((w) => w.amount >= counted).length >= terms.minContributors) return { level, demand };
  }
  return null;
}

/**
 * Amounts and highest prices for a run, drawn at random until they tell the story it is for. "price": four wallets buy and
 * one set its price too low, at a price above the lowest, with more demand than the pool takes. "price-miss": no level
 * fills. Which wallet loses is random, and nothing that is shown or committed names it.
 */
export function drawPriceRun(kind: PriceRun, wallets: number, random: (max: number) => number) {
  const terms = priceRunTerms(kind, wallets);
  const least = Math.floor(terms.low / wallets), most = Math.floor(terms.high / wallets);
  for (;;) {
    const drawn = Array.from({ length: wallets }, () => ({
      amount: BigInt(least + random(most - least)) * TOKEN + BigInt(random(Number(TOKEN))), level: random(PRICE_LEVELS),
    }));
    if (new Set(drawn.map((w) => w.amount)).size !== wallets) continue;
    const end = clearingOf(terms, drawn);
    if (kind === "price-miss" ? !end : end && end.level > 0 && end.demand > poolAtLevel(terms, end.level) && drawn.filter((w) => w.level < end.level).length === 1) {
      return drawn;
    }
  }
}
