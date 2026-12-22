import ten from "../data/flap-run-10.json" with { type: "json" };
import twentyThree from "../data/flap-run-23.json" with { type: "json" };
import deployment from "../data/bsc-testnet.json" with { type: "json" };

const { launcherFactory, confidentialQuoteToken } = deployment.previousDeployments.v3_0_0;

/** The two runs that went all the way to dividends. Run 10 used older contracts and opens only from links already shared. */
export const flapRuns = {
  10: {
    ...ten, name: "CipherRaise Five", symbol: "CRFIVE", version: "v3.0.0",
    factory: launcherFactory, quoteToken: confidentialQuoteToken, creator: ten.wallets[0],
  },
  23: twentyThree,
};
export type FlapRun = keyof typeof flapRuns;
/** `scripts/evidence-run.ts` in `dividends` mode, on the contracts new raises use. */
export const flapDemo = flapRuns[23];
export const flapTokenUrl = (token: string) => `https://testnet.flap.sh/bnb-testnet/${token.toLowerCase()}`;
export const dividendDemo = "/proof?run=23&step=dividends";
export const holdersOf = (run: FlapRun) => ([1, 2, 3, 4, 5] as const).map((n, i) => {
  const { wallets, results, txHashes } = flapRuns[run];
  return {
    label: "ABCDE"[i],
    address: wallets[i],
    contribution: `wallet${n}.contribute` as const,
    share: `wallet${n}.claimTo` as const,
    dividend: `wallet${n}.dividend` as const,
    result: results[i],
    matched: results[i].localCheck === "pass" && results[i].receipt === txHashes[`wallet${n}.dividend`],
  };
});
export const demoHolders = holdersOf(23);
export const matchedDividends = demoHolders.filter(holder => holder.matched).length;
