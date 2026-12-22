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
import modules from "../data/openfour-run-13.json" with { type: "json" };
import eight from "../data/openfour-run-8.json" with { type: "json" };
import { demoHolders, flapDemo } from "./flap-demo.ts";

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
    | `run10.${keyof typeof flapDemo.txHashes}`
    | `run13.${keyof typeof modules.txHashes}`
    | `${"openfour" | "run8"}.${keyof typeof import("../data/bsc-testnet.json").openfour.run.txHashes}`][];
};

export const RUN_TEN: RunStep[] = [
  {
    title: "Raise", route: ["Five wallets", "One pool"],
    facts: [["Encrypted", "cUSD deposits"], ["Public", "Addresses and timing"]],
    receipts: [["Create", "run10.create"], ...demoHolders.map(({ label, contribution }): RunStep["receipts"][number] =>
      [`Wallet ${label}`, `run10.${contribution}`])],
  },
  {
    title: "Launch", route: ["Flap Portal", "CRFIVE"],
    facts: [["Funding", "Minimum met"], ["Public", "Pool total at close"]],
    receipts: [["Close", "run10.close"], ["Reveal", "run10.finalize"], ["Unwrap", "run10.finalizeUnwrap"], ["Launch", "run10.launch"]],
  },
  {
    title: "Shares", route: ["CRFIVE", "Five holders"],
    facts: [["Share checks", "Local to each wallet"], ["Rounding", "Down to base units"]],
    receipts: demoHolders.map(({ label, share }) => [`Wallet ${label}`, `run10.${share}`]),
  },
  {
    title: "Trade", route: ["Buy", "Sell"],
    facts: [["Trader", "Wallet D · One CRFIVE pool"], ["Result", "Trading tax generated"]],
    receipts: [["Buy", "run10.swap.buy"], ["Sell", "run10.swap.sell"]],
  },
  {
    title: "Vault", route: ["Trading tax", "Dividend vault"],
    facts: [["Asset", "cUSD"], ["Updated", "Dividend per unit contributed"]],
    receipts: [["Sync revenue", "run10.vault.syncRevenue"]],
  },
  {
    title: "Dividends", route: ["Vault", "Five wallets"],
    facts: [["Wallet B", "Signed and received cUSD"], ["Wallet A", "Paid gas for B"]],
    receipts: demoHolders.map(({ label, dividend, result }) => [`${label} · ${result.claim}`, `run10.${dividend}`]),
  },
];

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

function forkTrail(prefix: "openfour" | "run8" | "run13", total: string, unused: string): RunStep[] {
  const current = prefix === "run13";
  return [
  {
    title: "Raise",
    route: ["Three wallets", "OpenFour launcher"],
    facts: current
      ? [["Factory", "The one new raises use"], ["Modules", "Our trade and custom-data modules"]]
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
    facts: [...(current ? [["Minimum crowd", "3 wallets counted before the total was revealed"] as [string, string]] : []),
      ["Pool total", `${total} cWBNB base units`], ["Deposits", "Individually encrypted"]],
    receipts: [["Close", `${prefix}.close`], ...(current ? [["Count wallets", "run13.confirmCrowd"] as RunStep["receipts"][number]] : []), ["Finalize", `${prefix}.finalize`]],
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
    facts: [["Purchased", "Full sale allocation"], ["Returned", "Unused WBNB"], ["Migration", current ? "Core opened a PancakeSwap pool" : "Not checked"]],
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

export function proofHashes(record: typeof import("../data/bsc-testnet.json")): Record<string, string> {
  const { livePhase3E2E, evidence } = record.cipherraise;
  const hashes: Record<string, string> = { ...livePhase3E2E.txHashes, ...evidence.txHashes };
  for (const [step, hash] of Object.entries(record.openfour.run.txHashes)) {
    hashes[`openfour.${step}`] = hash;
  }
  for (const [step, hash] of Object.entries(eight.txHashes)) hashes[`run8.${step}`] = hash;
  for (const [step, hash] of Object.entries(flapDemo.txHashes)) hashes[`run10.${step}`] = hash;
  for (const [step, hash] of Object.entries(modules.txHashes)) hashes[`run13.${step}`] = hash;
  for (const [step, hash] of Object.entries(large.txHashes)) hashes[`run14.${step}`] = hash;
  for (const [step, hash] of Object.entries(audited.txHashes)) hashes[`run15.${step}`] = hash;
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
    title: "CRFIVE: five dividend balance checks",
    claim: "All five wallets checked their cUSD balances locally. Each increase matched the expected dividend.",
    status: "testnet",
    evidence: {
      kind: "tx", receipts: demoHolders.map(({ dividend, label, result }) => [`Wallet ${label} · ${result.claim}`, `run10.${dividend}`]),
      note: "Run 10 · One operator, five scripted wallets. Receipts confirm claims, not amounts.",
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
      note: "22 Dec 2026 · One scripted browser wallet of ours, on a practice raise with the same terms as the open raise. Its own amount was checked in the browser. Real wallet extensions were not tested.",
    },
  },
  {
    title: "Our modules ran inside OpenFour's Core",
    claim: "On our fork, OpenFour's Core built both CipherRaise modules into the launched token, let the raise buy, and moved the token to a PancakeSwap pool.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Create raise", "run13.create"], ["Count wallets", "run13.confirmCrowd"], ["Launch and pool", "run13.launch"]],
      note: "Run 13 · openfour-v1.4.0 · Our fork, not Four.meme production. One operator, three scripted wallets. Each wallet checked its shares and returned funds locally.",
    },
  },
  {
    title: "Outside buyer refused",
    claim: "An outside wallet tried to buy on the curve. The Core refused, because our trade module lets only the linked raise buy.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Open-curve token", "run13.openCurve.createToken"], ["Refused buy", "run13.outsider.buy"]],
      note: "Run 13 · Our fork. The refused transaction shows as failed on BscScan. It used a second token with the same modules, because a raise's own token sells out in the transaction that creates it.",
    },
  },
  {
    title: "Minimum crowd missed, total sealed",
    claim: "Three wallets joined a raise that needed five. It refunded all three, and the pool total was never opened.",
    status: "testnet",
    evidence: {
      kind: "tx",
      receipts: [["Close", "run12.close"], ["Count wallets", "run12.confirmCrowd"], ["Refund 1", "run12.wallet1.refund"], ["Refund 2", "run12.wallet2.refund"], ["Refund 3", "run12.wallet3.refund"]],
      note: "Run 12 · v3.2.0 · One operator, three scripted wallets. Zama refused to decrypt the total. Each wallet checked its restored balance locally.",
    },
  },
  {
    title: "Minimum crowd met",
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
    claim: "Sourcify matched all 12 active v3.2.0 / openfour-v1.4.0 contracts (including cancellable quote wrappers and OpenFour WBNB adapter v2).",
    status: "testnet",
    evidence: {
      kind: "verification",
      note: "21 Dec 2026 · Source matches are not audits. Neither beacon was verified. A standalone v3.2.0 launcher candidate (0x86D2…3c30, creation+runtime match) is staged for the legacy v3.0.0 beacon, and standalone OpenFour Slot-3/Slot-5 module implementations also matched.",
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
    title: "Automated launch by keeper",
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
    evidence: { kind: "file", path: "contracts/test/fork/", note: "Runs on forks, not on the live chains. Zama is not on mainnet." },
  },
  {
    claim: "Upgrading the legacy v3.0.0 beacon to the staged v3.2.0 launcher retains Run 2 refunds and Run 4 claims.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/fork/LauncherUpgrade.t.sol", note: "Tested against the deployed, Sourcify-verified v3.2.0 candidate (0x86D2…3c30, block 149782623) on a BSC Testnet fork; legacy _packedFlags preserved." },
  },
  {
    claim: "Raise, cap, claim, refund and signed-claim logic behaves as specified.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/unit/", note: "Runs on the Foundry FHE mock, not on Zama's live service." },
  },
  {
    claim: "Gas per step varied by at most 25 gas across 10, 50 and 100 wallets.",
    status: "tests",
    evidence: {
      kind: "file",
      path: "contracts/test/gas/GasByWalletCount.t.sol",
      note: "Mock coprocessor and mock Portal, so live gas differs per step. See docs/gas-table.md.",
    },
  },
  {
    claim: "Five properties hold over 200,000 random calls.",
    status: "tests",
    evidence: {
      kind: "file",
      path: "contracts/test/echidna/",
      note: "The finalize path and the tax vault were not covered. This was not an independent audit.",
    },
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
    claim: "A stalled close is cancelled with abortStalledClose and the contributor gets a refund.",
    status: "open",
    evidence: { kind: "none", reason: "Raise B's seven-day timeout ends on 26 Dec 2026. No live abort or refund recorded for this path yet." },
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
    evidence: { kind: "none", reason: "Run 10 checked five balances and their permissions with scripts, not wallet extensions on the hosted app." },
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

export function verifiedSources({ cipherraise, openfour }: typeof import("../data/bsc-testnet.json")) {
  return {
    contracts: {
      ...cipherraise.verification.contracts,
      ...openfour.verification.contracts,
      openFourWbnbAdapter: {
        contract: "Erc20QuoteAdapter",
        address: openfour.wbnbQuoteAdapter,
        url: `https://repo.sourcify.dev/97/${openfour.wbnbQuoteAdapter}`,
      },
    },
  };
}

export function unmatchedSources({ cipherraise, openfour }: typeof import("../data/bsc-testnet.json")) {
  return [
    ["Flap launcher beacon", cipherraise.launcherBeacon],
    ["Flap vault beacon", cipherraise.vaultBeacon],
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
