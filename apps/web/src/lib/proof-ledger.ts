/**
 * The proof ledger: what CipherRaise has shown, and how.
 *
 * Every claim carries one of three labels and the evidence for that label:
 *  - "testnet": a BSC Testnet receipt or published source match.
 *  - "tests": a test suite that passes on a mock or a fork. Needs a file path.
 *  - "open": not shown yet. Needs the reason and the owner of the next step.
 */

import crowd from "../data/flap-crowd-runs.json" with { type: "json" };
import visitor from "../data/visitor-check.json" with { type: "json" };
import large from "../data/flap-run-14.json" with { type: "json" };
import audited from "../data/flap-run-15.json" with { type: "json" };
import sharedView from "../data/shared-view.json" with { type: "json" };
import modules from "../data/openfour-run-13.json" with { type: "json" };
import twentyTwo from "../data/openfour-run-22.json" with { type: "json" };
import twentyFive from "../data/openfour-run-25.json" with { type: "json" };
import twentyEight from "../data/openfour-run-28.json" with { type: "json" };
import { currentRuns, hiddenLimits, keeperList, privateList } from "./current-runs.ts";
import eight from "../data/openfour-run-8.json" with { type: "json" };
import { demoHolders, flapRuns, holdersOf, type FlapRun } from "./flap-demo.ts";

export type ProofStatus = "testnet" | "tests" | "open";

/** What a row points at, before transaction keys are resolved to hashes. */
export type ProofEvidence =
  | { kind: "tx"; receipts: [label: string, key: string][]; note?: string }
  | { kind: "verification"; note?: string }
  | { kind: "file"; path: string; note?: string }
  | { kind: "none"; reason: string };

export interface ProofSpec {
  /** Lets a page link straight to this row: /proof?row=<id>. */
  id?: string;
  title?: string;
  claim: string;
  status: ProofStatus;
  evidence: ProofEvidence;
}

export interface ProofRow {
  id?: string;
  title?: string;
  claim: string;
  status: ProofStatus;
  receipts: { label: string; hash: string }[];
  /** Explorer pages that show verified source, for "testnet" rows backed by verification. */
  links?: { label: string; address: string; url: string }[];
  path?: string;
  note?: string;
  reason?: string;
}

const HASH = /^0x[0-9a-fA-F]{64}$/;

type RunStep = {
  route: [string, string];
  title: "Raise" | "Launch" | "Shares" | "Trade" | "Vault" | "Dividends" | "Close" | "Unwrap" | "Returns";
  facts: [label: string, value: string][];
  receipts: [string, keyof typeof import("../data/bsc-testnet.json").cipherraise.evidence.txHashes
    | `run${FlapRun}.${keyof typeof flapRuns[23]["txHashes"]}`
    | `run13.${keyof typeof modules.txHashes}`
    | `run22.${keyof typeof twentyTwo.txHashes}`
    | `${"openfour" | "run8"}.${keyof typeof import("../data/bsc-testnet.json").openfour.run.txHashes}`][];
};

function dividendTrail(run: FlapRun): RunStep[] {
  const { symbol } = flapRuns[run];
  const holders = holdersOf(run);
  return [
    {
      title: "Raise", route: ["Five wallets", "One pool"],
      facts: [["Encrypted", "cUSD deposits"], ["Public", "Addresses and timing"]],
      receipts: [["Create", `run${run}.create`], ...holders.map(({ label, contribution }): RunStep["receipts"][number] =>
        [`Wallet ${label}`, `run${run}.${contribution}`])],
    },
    {
      title: "Launch", route: ["Flap Portal", symbol],
      facts: [["Funding", "Minimum met"], ["Public", "Pool total at close"]],
      receipts: [["Close", `run${run}.close`], ["Reveal", `run${run}.finalize`], ["Unwrap", `run${run}.finalizeUnwrap`], ["Launch", `run${run}.launch`]],
    },
    {
      title: "Shares", route: [symbol, "Five holders"],
      facts: [["Share checks", "Local to each wallet"], ["Rounding", "Down to base units"]],
      receipts: holders.map(({ label, share }) => [`Wallet ${label}`, `run${run}.${share}`]),
    },
    {
      title: "Trade", route: ["Buy", "Sell"],
      facts: [["Trader", `Wallet D · One ${symbol} pool`], ["Result", "Trading tax generated"]],
      receipts: [["Buy", `run${run}.swap.buy`], ["Sell", `run${run}.swap.sell`]],
    },
    {
      title: "Vault", route: ["Trading tax", "Dividend vault"],
      facts: [["Asset", "cUSD"], ["Updated", "Dividend per unit contributed"]],
      receipts: [["Sync revenue", `run${run}.vault.syncRevenue`]],
    },
    {
      title: "Dividends", route: ["Vault", "Five wallets"],
      facts: [["Wallet B", "Signed and received cUSD"], ["Wallet A", "Paid gas for B"]],
      receipts: holders.map(({ label, dividend, result }) => [`${label} · ${result.claim}`, `run${run}.${dividend}`]),
    },
  ];
}

export const RUN_TEN = dividendTrail(10);
export const RUN_TWENTY_THREE = dividendTrail(23);

export const RUN_FOUR: RunStep[] = [
  {
    title: "Raise",
    route: ["Wallets A + B", "Launcher"],
    facts: [["Encrypted", "Deposit amounts"], ["Public", "Addresses and timing"]],
    receipts: [["Create", "ev4_newLauncher"], ["Wallet A", "ev4_contributeA"], ["Wallet B", "ev4_contributeB"]],
  },
  {
    title: "Launch",
    route: ["Launcher", "Flap pool"],
    facts: [["At close", "Pool total revealed"], ["At launch", "Flap pool created"]],
    receipts: [["Close", "ev4_close"], ["Reveal", "ev4_finalize"], ["Unwrap", "ev4_finalizeUnwrap"], ["Launch", "ev4_launch"]],
  },
  {
    title: "Shares",
    route: ["Launcher", "Wallets C + B"],
    facts: [["Wallet A", "Sent shares to C and relayed B’s claim"], ["Balances", "Encrypted"]],
    receipts: [["To C", "ev4_claimTo"], ["Relay for B", "ev4_claimToWithSig"]],
  },
  {
    title: "Trade",
    route: ["PancakeSwap", "Tax processor"],
    facts: [["Trades", "Scripted outside the app"], ["Result", "Trading tax generated"]],
    receipts: [["Buy", "ev4_buy"], ["Sell", "ev4_sell"]],
  },
  {
    title: "Vault",
    route: ["Tax processor", "Tax vault"],
    facts: [["Wrapped", "Test USD"], ["Public", "Total revenue"]],
    receipts: [["Sync revenue", "ev4_vaultSync"]],
  },
  {
    title: "Dividends",
    route: ["Tax vault", "Wallets A + B"],
    facts: [["Claims", "Both succeeded"], ["Amounts", "Neither wallet checked its payout"]],
    receipts: [["Direct", "ev4_vaultClaim"], ["Relayed", "ev4_vaultClaimToWithSig"]],
  },
];

function forkTrail(prefix: "openfour" | "run8" | "run13" | "run22", total: string, unused: string): RunStep[] {
  const modules = prefix === "run13" || prefix === "run22";
  return [
  {
    title: "Raise",
    route: ["Three wallets", "OpenFour launcher"],
    facts: modules
      ? [["Factory", prefix === "run22" ? "The one new raises use" : "openfour-v1.4.0"], ["Modules", "Our trade and custom-data modules"]]
      : prefix === "run8"
      ? [["Factory", "Recorded launcher and WBNB adapter"], ["Preset hash", "Fixed at creation · Required at launch"]]
      : [["Deposits", "Encrypted cWBNB"], ["Core", "Our testnet fork and signer"]],
    receipts: [
      ["Create", `${prefix}.create`], ["Wallet 1", `${prefix}.wallet1.contribute`],
      ["Wallet 2", `${prefix}.wallet2.contribute`], ["Wallet 3", `${prefix}.wallet3.contribute`],
    ],
  },
  {
    title: "Close",
    route: ["Encrypted pool", "Public total"],
    facts: [...(modules ? [["Minimum crowd", prefix === "run22" ? "3 wallets, compared while encrypted" : "3 wallets counted before the total was revealed"] as [string, string]] : []),
      ["Pool total", `${total} cWBNB base units`], ["Deposits", "Individually encrypted"]],
    receipts: [["Close", `${prefix}.close`], ...(prefix === "run13" ? [["Count wallets", "run13.confirmCrowd"] as RunStep["receipts"][number]] : []), ["Finalize", `${prefix}.finalize`]],
  },
  {
    title: "Unwrap",
    route: ["cWBNB", "WBNB"],
    facts: [["Converted", "Pooled balance"], ["Purchase", "Public WBNB"]],
    receipts: [["Unwrap", `${prefix}.finalizeUnwrap`]],
  },
  {
    title: "Launch",
    route: ["Launcher", "Sold-out curve"],
    facts: [["Purchased", "Full sale allocation"], ["Returned", "Unused WBNB"], ["Migration", modules ? "Core opened a PancakeSwap pool" : "Not checked"]],
    receipts: [["Launch", `${prefix}.launch`]],
  },
  {
    title: "Shares",
    route: ["Reserved tokens", "Three wallets"],
    facts: [["Local check", "Proportional shares rounded down"], ["Recorded", "Pass or fail only"]],
    receipts: [["Wallet 1", `${prefix}.wallet1.claimTo`], ["Wallet 2", `${prefix}.wallet2.claimTo`], ["Wallet 3", `${prefix}.wallet3.claimTo`]],
  },
  {
    title: "Returns",
    route: ["Unused quote", "Three wallets"],
    facts: [["Unused", `${unused} of ${total} cWBNB base units`], ["Local check", "Each wallet’s return rounded down"]],
    receipts: [["Wallet 1", `${prefix}.wallet1.claimLeftoverTo`], ["Wallet 2", `${prefix}.wallet2.claimLeftoverTo`], ["Wallet 3", `${prefix}.wallet3.claimLeftoverTo`]],
  },
  ];
}

export const RUN_SEVEN = forkTrail("openfour", "1,875", "20");
export const RUN_EIGHT = forkTrail("run8", BigInt(eight.total).toLocaleString("en-US"), String(BigInt(eight.leftoverWei) / 10n ** 12n));
export const RUN_THIRTEEN = forkTrail("run13", BigInt(modules.total).toLocaleString("en-US"), String(BigInt(modules.leftoverWei) / 10n ** 12n));
export const RUN_TWENTY_TWO = forkTrail("run22", BigInt(twentyTwo.total).toLocaleString("en-US"), String(BigInt(twentyTwo.leftoverWei) / 10n ** 12n));

export function proofHashes(record: typeof import("../data/bsc-testnet.json")): Record<string, string> {
  const { livePhase3E2E, evidence } = record.cipherraise;
  const hashes: Record<string, string> = { ...livePhase3E2E.txHashes, ...evidence.txHashes };
  for (const [step, hash] of Object.entries(record.openfour.run.txHashes)) {
    hashes[`openfour.${step}`] = hash;
  }
  for (const [step, hash] of Object.entries(eight.txHashes)) hashes[`run8.${step}`] = hash;
  for (const [run, { txHashes }] of Object.entries(flapRuns)) {
    for (const [step, hash] of Object.entries(txHashes)) hashes[`run${run}.${step}`] = hash;
  }
  for (const [step, hash] of Object.entries(modules.txHashes)) hashes[`run13.${step}`] = hash;
  for (const [step, hash] of Object.entries(twentyTwo.txHashes)) hashes[`run22.${step}`] = hash;
  for (const [step, hash] of Object.entries(twentyFive.txHashes)) hashes[`run25.${step}`] = hash;
  for (const [step, hash] of Object.entries(twentyEight.txHashes)) hashes[`run28.${step}`] = hash;
  for (const [run, { txHashes }] of Object.entries(currentRuns)) {
    for (const [step, hash] of Object.entries(txHashes)) hashes[`${run}.${step}`] = hash;
  }
  for (const [step, hash] of Object.entries(hiddenLimits.txHashes)) hashes[`run27.${step}`] = hash;
  for (const [step, hash] of Object.entries(privateList.txHashes)) hashes[`run29.${step}`] = hash;
  for (const [step, hash] of Object.entries(keeperList.txHashes)) hashes[`run30.${step}`] = hash;
  for (const [step, hash] of Object.entries(large.txHashes)) hashes[`run14.${step}`] = hash;
  for (const [step, hash] of Object.entries(audited.txHashes)) hashes[`run15.${step}`] = hash;
  for (const [step, hash] of Object.entries(sharedView.txHashes)) hashes[`share.${step}`] = hash;
  hashes["sealedPreset.presetValidator"] = record.openfour.sealedPreset.txHashes.presetValidator;
  hashes["visitor.create"] = visitor.createTx;
  hashes["visitor.contribute"] = visitor.contributeTx;
  for (const run of ["run11", "run12"] as const) {
    for (const [step, hash] of Object.entries(crowd[run].txHashes)) hashes[`${run}.${step}`] = hash;
  }
  return hashes;
}

/** The claims, in the order the page shows them. Keys name transactions in the deployment record. */
export const PROOF_SPECS: ProofSpec[] = [
  {
    id: "sealed-refund",
    title: "Failed raise kept its total sealed",
    claim: "Three wallets joined, but together they sent too little. The raise published a zero in place of its total, and all three got their money back.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run17.close"], ["Finalize with zero", "run17.finalize"], ["Refund 1", "run17.wallet1.refund"], ["Refund 2", "run17.wallet2.refund"], ["Refund 3", "run17.wallet3.refund"]],
      note: "Run 17 · v3.3.0 · One operator, three scripted wallets. Zama refused to decrypt the total. Each wallet checked its restored balance locally.",
    },
  },
  {
    title: "Too few wallets, total still sealed",
    claim: "Three wallets joined a raise that needed five. It refunded all three without publishing the total or the wallet count.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run18.close"], ["Finalize with zero", "run18.finalize"], ["Refund 1", "run18.wallet1.refund"], ["Refund 2", "run18.wallet2.refund"], ["Refund 3", "run18.wallet3.refund"]],
      note: "Run 18 · v3.3.0 · One operator, three scripted wallets. Zama refused to decrypt the total and the count. The list of wallets is public, so anyone can see three against five.",
    },
  },
  {
    id: "oversubscribed",
    title: "Above the hard cap, the rest came back",
    claim: "Three wallets sent more than the raise could take. The pool took exactly the hard cap, and each wallet got the same part of its money back with its shares.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run16.close"], ["Reveal total", "run16.finalize"], ["Launch", "run16.launch"], ["Claim 1", "run16.wallet1.claimTo"], ["Claim 2", "run16.wallet2.claimTo"], ["Claim 3", "run16.wallet3.claimTo"]],
      note: "Run 16 · v3.3.0 · One operator, three scripted wallets. Each wallet checked its returned amount locally.",
    },
  },
  {
    title: "Both minimums checked while encrypted",
    claim: "Five wallets joined a raise that needed three. The contract compared money and wallets while encrypted, then opened only the total and launched.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run19.close"], ["Reveal total", "run19.finalize"], ["Launch", "run19.launch"], ["Wallet 5 claims", "run19.wallet5.claimTo"]],
      note: "Run 19 · v3.3.0 · One operator, five scripted wallets. Zama refused to decrypt the wallet count. No trades or dividends in this run.",
    },
  },
  {
    title: "Same rules on our OpenFour fork",
    claim: "One raise took more than its hard cap and returned the rest. Another missed its minimum and refunded everyone with its total sealed.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Run 20 · Launch", "run20.launch"], ["Run 20 · Return 1", "run20.wallet1.claimLeftoverTo"], ["Run 20 · Return 2", "run20.wallet2.claimLeftoverTo"], ["Run 20 · Return 3", "run20.wallet3.claimLeftoverTo"],
        ["Run 21 · Finalize with zero", "run21.finalize"], ["Run 21 · Refund 1", "run21.wallet1.refund"], ["Run 21 · Refund 2", "run21.wallet2.refund"], ["Run 21 · Refund 3", "run21.wallet3.refund"]],
      note: "Runs 20 and 21 · openfour-v1.5.0 · Our fork, not Four.meme production. One operator, three scripted wallets in each.",
    },
  },
  {
    title: `${flapRuns[23].symbol}: five dividend balance checks`,
    claim: "All five wallets checked their cUSD balances locally. Each increase matched the expected dividend.",
    status: "testnet",
    evidence: {
      kind: "tx", receipts: demoHolders.map(({ dividend, label, result }) => [`Wallet ${label} · ${result.claim}`, `run23.${dividend}`]),
      note: "Run 23 · v3.3.0 · One operator, five scripted wallets. Receipts confirm claims, not amounts.",
    },
  },
  {
    id: "private-list",
    title: "Private list, proven without naming the member",
    claim: "The creator put eight codes on a list, and the chain got one number made from it. Five members proved they are on it, without saying which one, then contributed.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create", "run29.create"], ...[1, 2, 3, 4, 5].map((n): [string, string] => [`Join ${n}`, `run29.wallet${n}.join`]), ["Launch", "run29.launch"]],
      note: "Run 29 · v3.3.0 with a private list · One operator, five scripted wallets. We made all eight members, so this shows the proofs work, not that strangers stayed hidden.",
    },
  },
  {
    id: "hidden-limits",
    title: "Hidden price limits, one price for everyone",
    claim: "Five wallets each sealed a highest price. Four bought at one price. The fifth had set a lower one and got all its money back, with the same kind of claim.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run27.close"], ["Open price and demand", "run27.finalize"], ["Launch", "run27.launch"],
        ...[1, 2, 3, 4, 5].map((n): [string, string] => [`Claim ${n}`, `run27.wallet${n}.claimTo`])],
      note: "Run 27 · price-v0.1.0, a prototype · One operator, five scripted wallets. Each wallet checked its own claim locally. Zama refused to open a limit or the total of all wallets.",
    },
  },
  {
    id: "hosted-keeper",
    title: "Closed and launched by our hosted keeper",
    claim: "Five wallets joined a private-list raise and stopped. Our keeper found it, sent all four steps and launched the token 103 seconds after the sale ended.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run30.close"], ["Finalize", "run30.finalize"], ["Unwrap", "run30.finalizeUnwrap"], ["Launch", "run30.launch"]],
      note: "Run 30 · v3.3.0 with a private list · One operator, five scripted wallets. The keeper’s own wallet, 0x3EEc…8E0A, sent the four calls.",
    },
  },
  {
    title: "Large crowd: 50 test wallets",
    claim: "Fifty wallets each sent an encrypted amount to a raise that needed 30. The contract confirmed the count, opened only the pool total, and launched. All fifty claimed their shares.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Wallet 1 contributes", "run14.wallet1.contribute"], ["Wallet 50 contributes", "run14.wallet50.contribute"], ["Count wallets", "run14.confirmCrowd"],
        ["Reveal total", "run14.finalize"], ["Launch", "run14.launch"], ["Wallet 50 claims", "run14.wallet50.claimTo"]],
      note: "Run 14 · v3.2.0 · One operator, 50 scripted wallets, not 50 people. A contribution, settlement and a claim cost the same gas as with five wallets. It shows the contracts handle a crowd, not that one has joined.",
    },
  },
  {
    id: "gas-and-logs",
    title: "Gas and logs did not tell amounts apart",
    claim: "Fifty wallets sent different amounts, and 49 of 50 contributions matched: the same logs, and gas within 4 units once the random ciphertext bytes are taken off. The other was the raise's first, which also pays for setup.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Wallet 1 contributes", "run14.wallet1.contribute"], ["Wallet 50 contributes", "run14.wallet50.contribute"], ["Wallet 1 claims", "run14.wallet1.claimTo"], ["Wallet 50 claims", "run14.wallet50.claimTo"]],
      note: "Run 14 · v3.2.0 · Seven later runs on the current versions agree. Accepted contributions only, from our scripted wallets. It does not cover timing. docs/limits.md has the method.",
    },
  },
  {
    id: "auditor-read",
    title: "Named auditor read the contributions",
    claim: "On the Auditor page, the named auditor decrypted all three contributions exactly. A contributor who was not the auditor could not.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create with auditor", "run15.A.create"], ["Wallet A contributes", "run15.A.contribute"], ["Wallet B contributes", "run15.B.contribute"], ["Wallet C contributes", "run15.C.contribute"]],
      note: "Run 15 · One operator, four scripted browser wallets. The amounts were compared in our test. Receipts cannot prove a private read.",
    },
  },
  {
    id: "shared-view",
    title: "One amount shared, then taken back",
    claim: "A contributor let one new wallet read their amount. That wallet read it exactly, could not open anyone else's, and was refused again after the contributor stopped sharing.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Share for one day", "share.start"], ["Stop sharing", "share.stop"]],
      note: "26 Dec 2026 · Run 23 · Two scripted wallets of ours. Zama's service gave the refusals, 3 seconds after the stop. The amounts were compared in our test. Stopping cannot erase what a viewer already read.",
    },
  },
  {
    id: "one-price",
    title: "Contributors paid the pool's opening price",
    claim: "In five launches, contributors paid the same price per token that the Flap pool opened at. The first outside buyer got no better price than they did.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Run 14", "run14.launch"], ["Run 15", "run15.C.launch"], ["Run 16", "run16.launch"], ["Run 19", "run19.launch"], ["Run 23", "run23.launch"]],
      note: "Read from public pool reserves by check-launch-price.ts. Before trading tax and fees. If the creator keeps a share of the tokens, contributors pay more than the pool price, and the raise page says how much.",
    },
  },
  {
    id: "live-flow",
    title: "Contribution to claim on the live site",
    claim: "Three new wallets contributed, launched the token and claimed their shares through the live site. Each page showed its owner's amount and never another wallet's.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create", "run15.A.create"], ["Wallet C closes", "run15.C.close"], ["Reveal total", "run15.C.finalize"], ["Unwrap", "run15.C.finalizeUnwrap"], ["Launch", "run15.C.launch"],
        ["Wallet A claims", "run15.A.claim"], ["Wallet B claims", "run15.B.claim"], ["Wallet C claims", "run15.C.claim"]],
      note: "Run 15 · v3.2.0 · One operator, scripted browser wallets. Real wallet extensions and people outside the team were not tested. No trades or dividends in this run.",
    },
  },
  {
    title: "A new wallet joins through the live site",
    claim: "On the live site, a brand-new wallet took test USD, wrapped it, sent an encrypted amount and read back only its own amount.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create practice raise", "visitor.create"], ["Encrypted contribution", "visitor.contribute"]],
      note: "22 Dec 2026 · v3.3.0 · One scripted browser wallet of ours, on a practice raise with the same terms as the open raise. Its own amount was checked in the browser. Real wallet extensions were not tested.",
    },
  },
  {
    title: "Our modules ran inside OpenFour's Core",
    claim: "On our fork, OpenFour's Core built both CipherRaise modules into the launched token, let the raise buy, and moved the token to a PancakeSwap pool.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create raise", "run22.create"], ["Close", "run22.close"], ["Launch and pool", "run22.launch"]],
      note: "Run 22 · openfour-v1.5.0 · Our fork, not Four.meme production. One operator, three scripted wallets. Each wallet checked its shares and returned funds locally.",
    },
  },
  {
    title: "Outside buyer refused",
    claim: "An outside wallet tried to buy on the curve. The Core refused, because our trade module lets only the linked raise buy.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Open-curve token", "run22.openCurve.createToken"], ["Refused buy", "run22.outsider.buy"]],
      note: "Run 22 · Our fork. The refused transaction shows as failed on BscScan. It used a second token with the same modules, because a raise's own token sells out in the transaction that creates it.",
    },
  },
  {
    id: "preset-validator",
    title: "Mismatched token refused",
    claim: "Our validator checks each token before the Core creates it. It let a raise launch, then refused a token whose two modules named different raises.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Validator in our preset", "sealedPreset.presetValidator"], ["Launch and pool", "run28.launch"], ["Refused token", "run28.mismatched.createToken"]],
      note: "Run 28 · openfour-v1.5.0 · Our fork, not Four.meme production. One operator, three scripted wallets. The refused transaction shows as failed on BscScan.",
    },
  },
  {
    id: "mainnet-supply",
    title: "A size Four.meme's mainnet accepts",
    claim: "A raise on our fork sold 800 million of 1 billion tokens, and the rest went to a PancakeSwap pool. Four.meme sells at most 1 billion on mainnet.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create raise", "run25.create"], ["Reveal total", "run25.finalize"], ["Launch and pool", "run25.launch"]],
      note: "Run 25 · openfour-v1.5.0 · Our fork, not Four.meme production. One operator, three scripted wallets. The total opened about six hours after the close, because Zama's testnet service was slow.",
    },
  },
  {
    title: "Minimum crowd missed on v3.2.0",
    claim: "Three wallets joined a raise that needed five. It refunded all three, and the pool total was never opened.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run12.close"], ["Count wallets", "run12.confirmCrowd"], ["Refund 1", "run12.wallet1.refund"], ["Refund 2", "run12.wallet2.refund"], ["Refund 3", "run12.wallet3.refund"]],
      note: "Run 12 · v3.2.0 · One operator, three scripted wallets. Zama refused to decrypt the total. Each wallet checked its restored balance locally.",
    },
  },
  {
    title: "Minimum crowd met on v3.2.0",
    claim: "Five wallets joined a raise that needed three. The contract confirmed the count before opening the pool total, then launched.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run11.close"], ["Count wallets", "run11.confirmCrowd"], ["Reveal total", "run11.finalize"], ["Launch", "run11.launch"]],
      note: "Run 11 · v3.2.0 · One operator, five scripted wallets. All five claimed shares. No trades or dividends in this run.",
    },
  },
  {
    title: "Raise created through Flap",
    claim: "Flap Portal created the testnet raise.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Create raise", "run1_newLauncher"]] },
  },
  {
    title: "Two encrypted contributions",
    claim: "Two wallets contributed. Their addresses are public, but the amounts are encrypted.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Wallet A", "run1_aliceContribute1250"], ["Wallet B", "run1_bobContribute750"]] },
  },
  {
    title: "Pool total revealed",
    claim: "At close, the contract verified the decryption proof and published the pool total.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Close", "run1_close"], ["Reveal total", "run1_finalize"], ["Unwrap", "run1_finalizeUnwrap"]] },
  },
  {
    title: "Flap token launch",
    claim: "The Portal launched a token with an address ending in 7777.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Launch", "run1_launch"]] },
  },
  {
    title: "Source matches on Sourcify",
    claim: "Sourcify matched all 16 contracts that new raises use, on v3.3.0, openfour-v1.5.0, and price-v0.1.0.",
    status: "testnet",
    evidence: {
      kind: "verification",
      note: "30 Dec 2026 · Source matches are not audits. Beacons were not verified. All 12 v3.3.0/openfour-v1.5.0 active contracts matched on 22 Dec and all 4 price-v0.1.0 contracts matched on 30 Dec. A standalone v3.2.0 launcher candidate (0x86D2…3c30) is staged for the legacy v3.0.0 beacon.",
    },
  },
  {
    title: "LP tokens burned",
    claim: "The dead address held all but 1,000 of the pool’s 10²⁴ LP units. The zero address held the rest.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Pool creation", "run1_launch"]],
      note: "One pool read on 19 Dec 2026. The launch receipt identifies the pool.",
    },
  },
  {
    title: "Redirected and relayed shares",
    claim: "One holder sent shares to another address. The other signed a claim naming the relayer.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Redirected claim", "run1_aliceClaimTo"], ["Relayed claim", "run1_bobClaimToWithSig"]] },
  },
  {
    title: "Creator vesting and release",
    claim: "The creator received 10% of the reserve on a 30-day vesting schedule and released part of it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Launch", "run1_launch"], ["Release", "run1_creatorRelease"]],
      note: "19 Dec 2026 · The creator’s 50 million token allocation is public. Individual contributions are encrypted.",
    },
  },
  {
    title: "Dividend claimed, amount unchecked",
    claim: "The vault recorded trading tax before the dividend claim. The receipt does not show the payout amount.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Buy", "run1_v2BuyToken"], ["Sync revenue", "run1_vaultSyncRevenue"], ["Claim", "run1_vaultAliceClaimTo"]] },
  },
  {
    title: "Refund below minimum",
    claim: "The raise missed its minimum. The contributor claimed a refund.",
    status: "testnet",
    evidence: { kind: "tx", receipts: [["Create", "run2_newLauncher"], ["Close", "run2_close"], ["Finalize", "run2_finalize"], ["Refund", "run2_refund"]] },
  },
  {
    title: "Three wallets claimed shares",
    claim: "Three wallets contributed different amounts and claimed their shares after launch.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Deposit 1", "ev1_wallet1_contribute"], ["Deposit 2", "ev1_wallet2_contribute"], ["Deposit 3", "ev1_wallet3_contribute"],
        ["Launch", "ev1_launch"], ["Claim 1", "ev1_wallet1_claimTo"], ["Claim 2", "ev1_wallet2_claimTo"], ["Claim 3", "ev1_wallet3_claimTo"],
      ],
      note: "Run 1 · A script used equal public wraps. This was not a browser test.",
    },
  },
  {
    title: "Launch by a second wallet",
    claim: "A second wallet contributed, closed the raise and launched it in the app. A relayer submitted a signed claim.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Create", "ev3_newLauncher"], ["Deposit A", "ev3_contributeA"], ["Deposit B", "ev3_contributeB"],
        ["Close", "ev3_close"], ["Finalize", "ev3_finalize"], ["Unwrap", "ev3_finalizeUnwrap"], ["Launch", "ev3_launch"],
        ["Relayed claim", "ev3_claimToWithSig"], ["Direct claim", "ev3_claim"],
      ],
      note: "Local Chromium with two injected wallets, not hosted extensions. Each holder could infer the other deposit from the total.",
    },
  },
  {
    title: "Run 4 with relayed claims",
    claim: "The creator sent shares to a third wallet and relayed another holder’s share and dividend claims.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: RUN_FOUR.flatMap(step => step.receipts.map(([label, key]): [string, string] => [`${step.title} · ${label}`, key])),
      note: "Local app with injected wallets and scripted trades. No hosted extension test or dividend amount check.",
    },
  },
  {
    title: "Three refund balances restored",
    claim: "After the raise missed its minimum, all three wallets recovered their starting balances.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Close", "ev2_close"], ["Finalize", "ev2_finalize"], ["Refund 1", "ev2_wallet1_refund"],
        ["Refund 2", "ev2_wallet2_refund"], ["Refund 3", "ev2_wallet3_refund"],
      ],
      note: "Run 2 · Each wallet checked its own balance locally. Only pass or fail was recorded.",
    },
  },
  {
    title: "Contribution scan across two runs",
    claim: "No contribution amount appears in the transactions, logs or sampled launcher and vault storage from Runs 1 and 2.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Run 1 · Launch", "ev1_launch"], ["Run 2 · Finalize", "ev2_finalize"]],
      note: "The scan covered the first 128 slots and per-wallet entries, not internal calls or all storage.",
    },
  },
  {
    title: "Outside wallet denied access",
    claim: "The holder could decrypt their contribution and share. An unrelated wallet could not.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Contribution", "ev1_wallet1_contribute"], ["Share claim", "ev1_wallet1_claimTo"]],
      note: "Run 1 · The script required an explicit denial. A relayer outage would not count.",
    },
  },
  {
    title: "Named auditor permissions",
    claim: "Auditor A could read both deposits. Wallet B could read only its own. Neither was public.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create", "keeper_create"], ["Deposit A", "keeper_contributeA"], ["Deposit B", "keeper_contributeB"]],
      note: "Block 149627825 · Permission flags only. No decryption or Auditor page test.",
    },
  },
  {
    title: "Earlier launch by a keeper on our computer",
    claim: "The keeper closed the raise, finalized the total, unwrapped the funds and launched the token.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "keeper_close"], ["Finalize", "keeper_finalize"], ["Unwrap", "keeper_finalizeUnwrap"], ["Launch", "keeper_launch"]],
      note: "Local Docker run · The keeper used the creator’s wallet. Only its logs distinguish the two.",
    },
  },
  {
    title: "Vault relay and share conversion",
    claim: "A relayer submitted a signed dividend claim. A holder converted an encrypted share into public tokens.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Relayed claim", "lp_vaultClaimToWithSig"], ["Unwrap", "lp_unwrapShare"], ["Finalize", "lp_finalizeUnwrapShare"]],
      note: "Unwrapping a share makes the amount public.",
    },
  },
  {
    title: "Refund after abortLaunch",
    claim: "After the 24-hour delay, abortLaunch enabled a refund and the contributor claimed it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Abort launch", "abortLaunch"], ["Refund", "abortLaunchRefund"]],
      note: "Flap raise A · Deliberate delay, not keeper recovery. The receipt does not prove balance restoration.",
    },
  },
  {
    title: "Refund after a stalled close",
    claim: "Seven days after an unfinished close, abortStalledClose enabled a refund and the contributor claimed it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Abort close", "abortStalledClose"], ["Refund", "abortStalledCloseRefund"]],
      note: "Flap raise B · We left the close unfinished on purpose. Zama had not failed.",
    },
  },
  {
    title: "OpenFour v1.3 preset sold out",
    claim: "The launch matched the preset. Three wallets claimed shares and unused funds.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Create", "run8.create"], ["Launch", "run8.launch"], ["Return 1", "run8.wallet1.claimLeftoverTo"],
        ["Return 2", "run8.wallet2.claimLeftoverTo"], ["Return 3", "run8.wallet3.claimLeftoverTo"],
      ],
      note: "Run 8 · Our scripted testnet fork, not Four.meme production. Wallets checked both payouts locally.",
    },
  },
  {
    title: "OpenFour v1.1 sale and returns",
    claim: "Our OpenFour fork sold out. Three wallets claimed their share of the unused funds.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Launch", "openfour.launch"], ["Return 1", "openfour.wallet1.claimLeftoverTo"],
        ["Return 2", "openfour.wallet2.claimLeftoverTo"], ["Return 3", "openfour.wallet3.claimLeftoverTo"],
      ],
      note: "Run 7 · Our testnet signer, not Four.meme production. Pool migration was not verified.",
    },
  },
  {
    claim: "The Flap launch path works on forks of BSC mainnet and BSC testnet.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/fork/", note: "Flap's real Portal on forks of the live chains. Zama's test kit does the encryption, because its service does not run on a fork. Zama has contracts on BNB Smart Chain but has not opened the network." },
  },
  {
    claim: "Our OpenFour launcher and both modules work with Four.meme's own testnet and mainnet contracts.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/fork/OpenFourOfficialCore.fork.t.sol", note: "On local copies of both chains. The tests stand in for Four.meme's owner, so they show that the contracts fit together, not that Four.meme approved anything." },
  },
  {
    claim: "Upgrading the legacy v3.0.0 beacon to the staged v3.2.0 launcher retains Run 2 refunds and Run 4 claims.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/fork/LauncherUpgrade.t.sol", note: "Tested against the deployed, Sourcify-verified v3.2.0 candidate (0x86D2…3c30, block 149782623) on a BSC Testnet fork; legacy _packedFlags preserved." },
  },
  {
    claim: "Raise, cap, claim, refund and signed-claim logic behaves as specified.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/unit/", note: "Runs on BSC Testnet state with our partners' deployed contracts. Zama's test kit does the encryption, not its live service." },
  },
  {
    claim: "Random raises always pay out what they owe, and a failed one never opens its total.",
    status: "tests",
    evidence: {
      kind: "file",
      path: "contracts/test/fuzz/",
      note: "Random wallets, amounts and terms through whole raises on both launchers. This is not an independent audit.",
    },
  },
  {
    claim: "The random tests catch bugs: 66 of 66 planted ones.",
    status: "tests",
    evidence: { kind: "file", path: "scripts/seeded-bugs.py", note: "Plants one bug at a time in a copy of the contracts and requires a test to fail." },
  },
  {
    claim: "The Flap Guardian switches the legacy v3.0.0 launcher beacon to the staged v3.2.0 implementation.",
    status: "open",
    evidence: {
      kind: "none",
      reason: "Staged and Sourcify-verified at 0x86D2…3c30 (block 149782623, tx 0x9338…0f10). Only the Flap Guardian multisig can upgrade the beacon.",
    },
  },
  {
    claim: "A wallet from outside the team joins a raise.",
    status: "open",
    evidence: {
      kind: "none",
      reason: "Every recorded run used our own wallets. Our open raise accepts anyone until 21 January 2027, and no one had joined by 22 December 2026.",
    },
  },
  {
    title: "Run 4 permissions, not amounts",
    claim: "Of the three wallets, only the holder could read each sampled share, dividend and quote balance.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [
        ["Share", "ev4_claimTo"], ["Relayed share", "ev4_claimToWithSig"],
        ["Dividend", "ev4_vaultClaim"], ["Relayed dividend", "ev4_vaultClaimToWithSig"],
      ],
      note: "Block 149577966 · Public decryption was off for all six records. Permissions do not prove payout amounts.",
    },
  },
  {
    claim: "Five hosted wallets verify the dividends they received.",
    status: "open",
    evidence: { kind: "none", reason: "Run 23 checked five balances and their permissions with scripts, not wallet extensions on the hosted app." },
  },
  {
    claim: "Our contracts are verified on BscScan.",
    status: "open",
    evidence: {
      kind: "none",
      reason: "No submission to BscScan. See the separate Sourcify matches and exclusions under Shown on testnet.",
    },
  },
];

export function verifiedSources({ cipherraise, openfour, priceLimit, whitelist }: typeof import("../data/bsc-testnet.json")) {
  return {
    contracts: {
      ...cipherraise.verification.contracts,
      ...openfour.verification.contracts,
      openFourWbnbAdapter: {
        contract: "Erc20QuoteAdapter",
        address: openfour.wbnbQuoteAdapter,
        url: `https://repo.sourcify.dev/97/${openfour.wbnbQuoteAdapter}`,
      },
      ...priceLimit.verification.contracts,
      ...whitelist.verification.contracts,
    },
  };
}

export function unmatchedSources({ cipherraise, openfour, priceLimit, whitelist }: typeof import("../data/bsc-testnet.json")) {
  return [
    ["Flap launcher beacon", cipherraise.launcherBeacon],
    ["Flap vault beacon", cipherraise.vaultBeacon],
    ["Flap price-limit beacon", priceLimit.launcherBeacon],
    ["Flap private-list beacon", whitelist.launcherBeacon],
    ["OpenFour Core", openfour.core],
    ["OpenFour Registry", openfour.registry],
  ] as const;
}

/** Resolve transaction keys to hashes. A key missing from the record becomes an empty list, which `problems` reports. */
export function buildProofRows(
  txHashes: Record<string, string>,
  specs: ProofSpec[] = PROOF_SPECS,
  verification: { contracts: Record<string, { contract: string; address: string; url: string }> } | undefined = undefined,
): ProofRow[] {
  return specs.map((spec) => {
    const ev = spec.evidence;
    if (ev.kind === "tx") {
      return {
        id: spec.id,
        title: spec.title,
        claim: spec.claim,
        status: spec.status,
        receipts: ev.receipts.map(([label, key]) => ({ label, hash: txHashes[key] })).filter(r => typeof r.hash === "string"),
        note: ev.note,
      };
    }
    if (ev.kind === "verification") {
      const links = Object.values(verification?.contracts ?? {}).map((c) => ({
        label: c.contract,
        address: c.address,
        url: c.url,
      }));
      return { title: spec.title, claim: spec.claim, status: spec.status, receipts: [], links, note: ev.note };
    }
    if (ev.kind === "file") {
      return { claim: spec.claim, status: spec.status, receipts: [], path: ev.path, note: ev.note };
    }
    return { claim: spec.claim, status: spec.status, receipts: [], reason: ev.reason };
  });
}

/** Rules a ledger must keep. Returns one message per broken rule; an empty list means it holds. */
export function problems(rows: ProofRow[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.status === "testnet") {
      if (row.receipts.length === 0 && !row.links?.length) out.push(`"${row.claim}" says testnet but has no transaction hash`);
      for (const l of row.links ?? []) if (!/^https:\/\//.test(l.url)) out.push(`"${row.claim}" has a non-https link: ${l.url}`);
      for (const { hash } of row.receipts) if (!HASH.test(hash)) out.push(`"${row.claim}" has a malformed hash: ${hash}`);
    }
    if (row.status === "tests" && !row.path) out.push(`"${row.claim}" says tests but names no file`);
    if (row.status === "open" && !row.reason) out.push(`"${row.claim}" is open but gives no reason`);
    if (row.status !== "testnet" && row.receipts.length > 0) out.push(`"${row.claim}" carries hashes but is not labelled testnet`);
  }
  return out;
}
