import ten from "../data/flap-run-10.json" with { type: "json" };

export const flapDemo = ten;
export const flapTokenUrl = (token: string) => `https://testnet.flap.sh/bnb-testnet/${token.toLowerCase()}`;
export const dividendDemo = "/proof?run=10&step=dividends";
export const demoHolders = ([1, 2, 3, 4, 5] as const).map((n, i) => ({
  label: "ABCDE"[i],
  address: ten.wallets[i],
  contribution: `wallet${n}.contribute` as const,
  share: `wallet${n}.claimTo` as const,
  dividend: `wallet${n}.dividend` as const,
  result: ten.results[i],
  matched: ten.results[i].localCheck === "pass" && ten.results[i].receipt === ten.txHashes[`wallet${n}.dividend`],
}));
export const matchedDividends = demoHolders.filter(holder => holder.matched).length;
