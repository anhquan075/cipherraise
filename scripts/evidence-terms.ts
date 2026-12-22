export type Mode = "launch" | "refund" | "abort" | "crowd" | "crowd-miss";

const TOKEN = 1_000_000n; // one token at 6 decimals

/**
 * The public terms of a recorded raise, and the range its random total is drawn from (whole tokens).
 * The contract refuses a minimum crowd that fewer wallets could fill alone: (minContributors - 1) * walletCap must be
 * below hardCap. So the crowd modes use a lower wallet limit. The crowd-miss total is above the minimum raise on
 * purpose: the money is enough, and only the missing wallets can cause the refund.
 */
export function raiseTerms(mode: Mode, wallets: number) {
  const base = { minRaise: 2_000n * TOKEN, hardCap: 3_000n * TOKEN, walletCap: 3_000n * TOKEN, minContributors: 0, low: 2_100, high: 2_900 };
  if (mode === "crowd" || mode === "crowd-miss") {
    if (wallets < 3) throw new Error(`${mode} needs at least 3 wallets`);
    if (mode === "crowd") return { ...base, walletCap: 1_000n * TOKEN, minContributors: 3 };
    if (wallets >= 5) throw new Error("crowd-miss needs fewer than 5 wallets, its minimum crowd");
    return { ...base, hardCap: 5_000n * TOKEN, walletCap: 1_000n * TOKEN, minContributors: 5 };
  }
  return mode === "launch" ? base : { ...base, low: 500, high: 900 };
}

/**
 * The raise anyone can join, for as long as the contract allows. The wallet limit equals one press of the site's test
 * USD button, and the cap leaves room for a hundred full wallets.
 */
export const openRaiseTerms = {
  minRaise: 2_000n * TOKEN, hardCap: 200_000n * TOKEN, walletCap: 2_000n * TOKEN, minContributors: 3, saleDuration: 30 * 24 * 60 * 60,
};
