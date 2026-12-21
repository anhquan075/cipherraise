/**
 * The proof ledger: what CipherRaise has shown, and how.
 *
 * Every claim carries one of three labels and the evidence for that label:
 *  - "testnet": a BSC Testnet receipt or published source match.
 *  - "tests": a test suite that passes on a mock or a fork. Needs a file path.
 *  - "open": not shown yet. Needs the reason and the owner of the next step.
 */

import eight from "../data/openfour-run-8.json" with { type: "json" };
import { demoHolders, flapDemo } from "./flap-demo.ts";

export type ProofStatus = "testnet" | "tests" | "open";

/** What a row points at, before transaction keys are resolved to hashes. */
export type ProofEvidence =
  | { kind: "tx"; keys: string[]; note?: string }
  | { kind: "verification"; note?: string }
  | { kind: "file"; path: string; note?: string }
  | { kind: "none"; reason: string };

export interface ProofSpec {
  title?: string;
  claim: string;
  status: ProofStatus;
  evidence: ProofEvidence;
}

export interface ProofRow {
  title?: string;
  claim: string;
  status: ProofStatus;
  /** Transaction hashes, for "testnet" rows. */
  hashes: string[];
  /** Explorer pages that show verified source, for "testnet" rows backed by verification. */
  links?: { label: string; url: string }[];
  path?: string;
  note?: string;
  reason?: string;
}

const HASH = /^0x[0-9a-fA-F]{64}$/;

type RunStep = {
  route: [string, string];
  title: "Raise" | "Launch" | "Shares" | "Trade" | "Vault" | "Dividends" | "Close" | "Unwrap" | "Returns";
  summary: string;
  receipts: [string, keyof typeof import("../data/bsc-testnet.json").cipherraise.evidence.txHashes
    | `run10.${keyof typeof flapDemo.txHashes}`
    | `${"openfour" | "run8"}.${keyof typeof import("../data/bsc-testnet.json").openfour.run.txHashes}`][];
};

export const RUN_TEN: RunStep[] = [
  {
    title: "Raise", route: ["Five wallets", "One pool"],
    summary: "Five test wallets pooled cUSD to launch CipherRaise Five. Zama FHE hides deposit amounts, not addresses or timing.",
    receipts: [["Create", "run10.create"], ...demoHolders.map(({ label, contribution }): RunStep["receipts"][number] =>
      [`Wallet ${label}`, `run10.${contribution}`])],
  },
  {
    title: "Launch", route: ["Flap Portal", "CRFIVE"],
    summary: "The raise met its minimum. The launcher revealed the total, unwrapped the pool and launched CRFIVE on Flap.",
    receipts: [["Close", "run10.close"], ["Reveal", "run10.finalize"], ["Unwrap", "run10.finalizeUnwrap"], ["Launch", "run10.launch"]],
  },
  {
    title: "Shares", route: ["CRFIVE", "Five holders"],
    summary: "Each wallet claimed its tokens and checked its encrypted balance against its share of the pool, rounded down.",
    receipts: demoHolders.map(({ label, share }) => [`Wallet ${label}`, `run10.${share}`]),
  },
  {
    title: "Trade", route: ["Buy", "Sell"],
    summary: "Wallet D bought CRFIVE and sold part of it through the same pool. These scripted trades generated trading tax.",
    receipts: [["Buy", "run10.swap.buy"], ["Sell", "run10.swap.sell"]],
  },
  {
    title: "Vault", route: ["Trading tax", "Dividend vault"],
    summary: "The vault converted the collected revenue to cUSD and updated the dividend owed per unit contributed.",
    receipts: [["Sync revenue", "run10.vault.syncRevenue"]],
  },
  {
    title: "Dividends", route: ["Vault", "Five wallets"],
    summary: "Four wallets claimed directly. B signed a claim and A paid the gas. B still received the dividend.",
    receipts: demoHolders.map(({ label, dividend, result }) => [`${label} · ${result.claim}`, `run10.${dividend}`]),
  },
];

export const RUN_FOUR: RunStep[] = [
  {
    title: "Raise",
    route: ["Wallets A + B", "Launcher"],
    summary: "Amounts encrypted. Addresses and timing public.",
    receipts: [["Create", "ev4_newLauncher"], ["Wallet A", "ev4_contributeA"], ["Wallet B", "ev4_contributeB"]],
  },
  {
    title: "Launch",
    route: ["Launcher", "Flap pool"],
    summary: "Flap launched the pool after the total became public.",
    receipts: [["Close", "ev4_close"], ["Reveal", "ev4_finalize"], ["Unwrap", "ev4_finalizeUnwrap"], ["Launch", "ev4_launch"]],
  },
  {
    title: "Shares",
    route: ["Launcher", "Wallets C + B"],
    summary: "A sent shares to C and relayed B’s claim. Balances stay encrypted.",
    receipts: [["To C", "ev4_claimTo"], ["Relay for B", "ev4_claimToWithSig"]],
  },
  {
    title: "Trade",
    route: ["PancakeSwap", "Tax processor"],
    summary: "Scripted trades outside the app generated tax.",
    receipts: [["Buy", "ev4_buy"], ["Sell", "ev4_sell"]],
  },
  {
    title: "Vault",
    route: ["Tax processor", "Tax vault"],
    summary: "The vault wrapped test USD. Total revenue is public.",
    receipts: [["Sync revenue", "ev4_vaultSync"]],
  },
  {
    title: "Dividends",
    route: ["Tax vault", "Wallets A + B"],
    summary: "Both claims succeeded. Neither wallet checked the payout amount.",
    receipts: [["Direct", "ev4_vaultClaim"], ["Relayed", "ev4_vaultClaimToWithSig"]],
  },
];

function forkTrail(prefix: "openfour" | "run8", total: string, unused: string): RunStep[] {
  return [
  {
    title: "Raise",
    route: ["Three wallets", "OpenFour launcher"],
    summary: prefix === "run8"
      ? "The factory recorded the launcher and its WBNB adapter. The launcher required the preset hash committed at creation."
      : "Three wallets contributed encrypted cWBNB. This scripted run used our own Core fork and signer.",
    receipts: [
      ["Create", `${prefix}.create`], ["Wallet 1", `${prefix}.wallet1.contribute`],
      ["Wallet 2", `${prefix}.wallet2.contribute`], ["Wallet 3", `${prefix}.wallet3.contribute`],
    ],
  },
  {
    title: "Close",
    route: ["Encrypted pool", "Public total"],
    summary: `The raise closed with ${total} cWBNB base units. Individual deposits stayed encrypted.`,
    receipts: [["Close", `${prefix}.close`], ["Finalize", `${prefix}.finalize`]],
  },
  {
    title: "Unwrap",
    route: ["cWBNB", "WBNB"],
    summary: "The launcher converted the pooled balance to public WBNB for the purchase.",
    receipts: [["Unwrap", `${prefix}.finalizeUnwrap`]],
  },
  {
    title: "Launch",
    route: ["Launcher", "Sold-out curve"],
    summary: "The launcher bought the full sale allocation. The fork returned unused WBNB. Pool migration was not checked.",
    receipts: [["Launch", `${prefix}.launch`]],
  },
  {
    title: "Shares",
    route: ["Reserved tokens", "Three wallets"],
    summary: "Each wallet privately checked its proportional share, rounded down. Only pass or fail was recorded.",
    receipts: [["Wallet 1", `${prefix}.wallet1.claimTo`], ["Wallet 2", `${prefix}.wallet2.claimTo`], ["Wallet 3", `${prefix}.wallet3.claimTo`]],
  },
  {
    title: "Returns",
    route: ["Unused quote", "Three wallets"],
    summary: `${unused} of ${total} cWBNB base units remained. Each wallet checked its returned share locally, rounded down.`,
    receipts: [["Wallet 1", `${prefix}.wallet1.claimLeftoverTo`], ["Wallet 2", `${prefix}.wallet2.claimLeftoverTo`], ["Wallet 3", `${prefix}.wallet3.claimLeftoverTo`]],
  },
  ];
}

export const RUN_SEVEN = forkTrail("openfour", "1,875", "20");
export const RUN_EIGHT = forkTrail("run8", BigInt(eight.total).toLocaleString("en-US"), String(BigInt(eight.leftoverWei) / 10n ** 12n));

export function proofHashes(record: typeof import("../data/bsc-testnet.json")): Record<string, string> {
  const { livePhase3E2E, evidence } = record.cipherraise;
  const hashes: Record<string, string> = { ...livePhase3E2E.txHashes, ...evidence.txHashes };
  for (const [step, hash] of Object.entries(record.openfour.run.txHashes)) {
    hashes[`openfour.${step}`] = hash;
  }
  for (const [step, hash] of Object.entries(eight.txHashes)) hashes[`run8.${step}`] = hash;
  for (const [step, hash] of Object.entries(flapDemo.txHashes)) hashes[`run10.${step}`] = hash;
  return hashes;
}

/** The claims, in the order the page shows them. Keys name transactions in the deployment record. */
export const PROOF_SPECS: ProofSpec[] = [
  {
    title: "CRFIVE: five dividend balance checks",
    claim: "All five wallets decrypted their own cUSD balances before and after claiming. Each increase matched the wallet’s entitlement.",
    status: "testnet",
    evidence: {
      kind: "tx", keys: demoHolders.map(({ dividend }) => `run10.${dividend}`),
      note: "Run 10 · One operator ran five scripted test wallets. Receipts confirm the claims, not the locally checked amounts.",
    },
  },
  {
    title: "Flap Portal creation",
    claim: "A raise is created through Flap's live Portal.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_newLauncher"] },
  },
  {
    title: "Two encrypted contributions",
    claim: "Two wallets send encrypted contributions to the raise.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_aliceContribute1250", "run1_bobContribute750"] },
  },
  {
    title: "Pool total revealed",
    claim: "The raise closes and the pool total is revealed with a decryption proof checked on chain.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_close", "run1_finalize", "run1_finalizeUnwrap"] },
  },
  {
    title: "Token launch at 0x…7777",
    claim: "A token launches through the live Portal, with a vanity address ending 7777.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_launch"] },
  },
  {
    title: "Source matches on Sourcify",
    claim: "Sourcify matched nine Flap contracts and the OpenFour v1.3 factory and implementation for new raises.",
    status: "testnet",
    evidence: {
      kind: "verification",
      note: "21 Dec 2026: both OpenFour runtime matches are exact. The nine Flap matches exclude metadata. These checks are not audits and do not verify the beacons.",
    },
  },
  {
    title: "LP tokens burned",
    claim: "The launch's LP supply is burned across the dead and zero addresses.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["run1_launch"],
      note: "The launch created the pool. A read of the pool on 19 Dec 2026 found 999,999,999,999,999,999,999,000 of 1e24 LP units at the dead address and 1,000 at the zero address, the pair's minimum liquidity. One pool read.",
    },
  },
  {
    title: "Redirected and relayed shares",
    claim: "Shares are claimed, one sent to another address and one through a signature that names its relayer.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_aliceClaimTo", "run1_bobClaimToWithSig"] },
  },
  {
    title: "Creator vesting and release",
    claim: "A creator share of 10% of the reserve goes to a vesting wallet at launch, vests over 30 days, and the creator releases from it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["run1_launch", "run1_creatorRelease"],
      note: "Read on chain on 19 Dec 2026: the wallet is owned by the creator, held 49,999,903.549 tokens and had released 96.45, together 50,000,000 of the 500,000,000 reserve. The tranche is public; only contribution amounts are private.",
    },
  },
  {
    title: "Dividend claimed, amount unchecked",
    claim: "Trading tax reaches the vault. A dividend claim succeeds, but the receipt does not prove its amount.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_v2BuyToken", "run1_vaultSyncRevenue", "run1_vaultAliceClaimTo"] },
  },
  {
    title: "Refund below minimum",
    claim: "A raise that misses its minimum refunds its contributor.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run2_newLauncher", "run2_close", "run2_finalize", "run2_refund"] },
  },
  {
    title: "Three wallets claimed shares",
    claim: "Three wallets with different encrypted amounts contribute, the raise launches, and each wallet claims its share.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev1_wallet1_contribute", "ev1_wallet2_contribute", "ev1_wallet3_contribute", "ev1_launch", "ev1_wallet1_claimTo", "ev1_wallet2_claimTo", "ev1_wallet3_claimTo"],
      note: "Recorded by script on 19 Dec 2026 (evidence/testnet-run-1), not through the app and not on video. Every wallet wraps the same amount, so a wrap says nothing about a contribution.",
    },
  },
  {
    title: "Non-creator launch in a local browser",
    claim: "A wallet that did not create the raise, in a fresh browser profile, contributes through the app, closes and launches it, and a claim signed by another wallet is relayed, all through the app alone.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev3_newLauncher", "ev3_contributeA", "ev3_contributeB", "ev3_close", "ev3_finalize", "ev3_finalizeUnwrap", "ev3_launch", "ev3_claimToWithSig", "ev3_claim"],
      note: "apps/web/e2e-live/stranger.spec.ts, 19 Dec 2026: two fresh browser profiles, each with an injected test wallet (not a wallet extension), headless Chromium. The creator made the raise on the Create page; the other wallet sent close, finalize and launch. Each wallet read its own share, and the two shares stood in the ratio of the contributions. Each wallet's page, console, network traffic and wallet calls were searched for the other's amount in several forms and had none; this is a string search, and a wallet that knows the public total and its own amount can subtract. A hosted app, a real wallet extension and a recording are still missing.",
    },
  },
  {
    title: "Run 4 with relayed claims",
    claim: "With the deployer account as creator, a raise with a 10% creator tranche is created, closed and launched through the app (reloading part-way), a claim goes to a third address, a relayed claim and a relayed vault dividend claim succeed, all through the app apart from the pool trades that made the tax.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: RUN_FOUR.flatMap((step) => step.receipts.map(([, key]) => key)),
      note: "apps/web/e2e-live/full-flow.spec.ts, 19 Dec 2026: the deployer account created the raise on the Create page (10% tranche over 30 days, shown on the Open raise before any contribution); a second wallet sent close, finalize and launch, with the page reloaded while Closing (the test does not show which page load sent finalize), and no other wallet sent a launcher event after the reload. The pool trades that made the tax were sent by the test script, not the app. The deployer claimed to a third address, relayed a second wallet's claim voucher and its vault dividend voucher. The two shares stood in the ratio of the contributions. A string search of each side's page, console, network and wallet calls found no other amount (one response body of the second wallet could not be read). The size of the dividend was not decrypted. Injected test wallets, not an extension; no hosted app or recording.",
    },
  },
  {
    title: "Three refund balances restored",
    claim: "A three-wallet raise that misses its minimum refunds every wallet, and each wallet's balance is back to what it wrapped.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev2_close", "ev2_finalize", "ev2_wallet1_refund", "ev2_wallet2_refund", "ev2_wallet3_refund"],
      note: "evidence/testnet-run-2-refund. Each wallet decrypted its own balance after the refund; the result is evidence/testnet-run-2-refund/balances-restored.txt (yes or no, no amount).",
    },
  },
  {
    title: "Contribution scan across two runs",
    claim: "No contribution amount appears in the transactions, their logs, or the first 128 storage slots and per-wallet entries of the launcher and the vault, for two recorded runs.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev1_launch", "ev2_finalize"],
      note: "scripts/check-no-amount-leak.ts, output in evidence/testnet-run-1/leak-check.txt and evidence/testnet-run-2-refund/leak-check.txt. It does not see amounts passed between contracts inside one call, and it is not a proof about all storage.",
    },
  },
  {
    title: "Outside wallet denied access",
    claim: "A wallet that is not the contributor is refused decryption of a contribution (user and public decryption) and of a share, while the contributor can decrypt its own.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev1_wallet1_contribute", "ev1_wallet1_claimTo"],
      note: "scripts/check-decrypt-denied.ts, output in evidence/testnet-run-1/decrypt-denied.txt. Only the access-control refusal counts; a relayer outage fails the check.",
    },
  },
  {
    title: "Named auditor permissions",
    claim: "In the keeper run, contributor A was the named auditor. A had access to both contribution records. B had access to B’s record but not A’s. Neither was public.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["keeper_create", "keeper_contributeA", "keeper_contributeB"],
      note: "The receipts identify the raise and contributors. The permission check at block 149627825 sampled A, B and public access. It did not decrypt amounts or test the Auditor page.",
    },
  },
  {
    title: "Automated launch by keeper",
    claim: "The keeper takes a raise from open to launched: after the contributions, the keeper alone sent the close, finalize, unwrap and launch.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["keeper_close", "keeper_finalize", "keeper_finalizeUnwrap", "keeper_launch"],
      note: "A local Docker run on 19 Dec 2026, not a hosted service. The keeper used the creator's wallet, so only its logs distinguish it from the creator.",
    },
  },
  {
    title: "Vault relay and share conversion",
    claim: "A signed vault claim is submitted by a separate relayer, and a share is converted back to the plain token.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["lp_vaultClaimToWithSig", "lp_unwrapShare", "lp_finalizeUnwrapShare"],
      note: "scripts/live-path-checks.ts quick, 19 Dec 2026. Converting a share back publishes its size.",
    },
  },
  {
    title: "Refund after abortLaunch",
    claim: "After the 24-hour delay, abortLaunch enabled a refund and the contributor claimed it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["abortLaunch", "abortLaunchRefund"],
      note: "20 Dec 2026 · Flap raise A. The raise was left unlaunched on purpose. This was not a keeper recovery. The refund receipt alone does not prove balance restoration.",
    },
  },
  {
    title: "Committed preset sold out",
    claim: "OpenFour v1.3 launched with the committed settings. Three wallets claimed shares and unused quote.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["run8.create", "run8.launch", "run8.wallet1.claimLeftoverTo", "run8.wallet2.claimLeftoverTo", "run8.wallet3.claimLeftoverTo"],
      note: "Run 8 · 21 Dec 2026. Our scripted testnet fork, not Four.meme production. Wallets checked both payouts locally. Receipts alone cannot prove amounts.",
    },
  },
  {
    title: "OpenFour fork sold out",
    claim: "On our OpenFour fork, the curve sold out and three wallets claimed the unspent quote.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["openfour.launch", "openfour.wallet1.claimLeftoverTo", "openfour.wallet2.claimLeftoverTo", "openfour.wallet3.claimLeftoverTo"],
      note: "Run 7 · 20 Dec 2026. Scripted with our own signer on BSC Testnet, not Four.meme production. Pool migration was not verified.",
    },
  },
  {
    claim: "The Flap launch path works on forks of BSC mainnet and BSC testnet.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/fork/", note: "Runs on forks, not on the live chains. Zama is not on mainnet." },
  },
  {
    claim: "Raise, cap, claim, refund and signed-claim logic behaves as specified.",
    status: "tests",
    evidence: { kind: "file", path: "contracts/test/unit/", note: "Runs on the Foundry FHE mock, not on Zama's live service." },
  },
  {
    claim: "No raise step costs more as the crowd grows: 10, 50 and 100 wallets agree to within 25 gas.",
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
    claim: "A stalled close is cancelled with abortStalledClose and the contributor gets a refund.",
    status: "open",
    evidence: { kind: "none", reason: "Raise B's seven-day timeout ends on 26 Dec 2026. No live abort or refund recorded for this path yet." },
  },
  {
    claim: "A named auditor decrypts a contribution through the Auditor page.",
    status: "open",
    evidence: { kind: "none", reason: "Through the SDK on 19 Dec 2026 the auditor wallet decrypted both contributions and they added up to the public total, and a stranger was refused. Not yet driven through the /auditor page, and no output file is committed." },
  },
  {
    claim: "A live raise with ten or more wallets.",
    status: "open",
    evidence: {
      kind: "none",
      reason: "Raises of up to three wallets have run live, so live gas and the coprocessor's limits at a larger crowd are unmeasured.",
    },
  },
  {
    title: "Run 4 permissions, not amounts",
    claim: "In Run 4, only the holder among the three test wallets had persistent access to each checked share balance, dividend record and quote balance.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["ev4_claimTo", "ev4_claimToWithSig", "ev4_vaultClaim", "ev4_vaultClaimToWithSig"],
      note: "Block 149577966: public decryption was off for all six handles. See evidence/testnet-run-4-full-flow/permissions.txt. Permission flags do not prove the amounts paid.",
    },
  },
  {
    claim: "Five hosted wallets verify the dividends they received.",
    status: "open",
    evidence: { kind: "none", reason: "Run 10 checked five balances and their permissions with scripts, not wallet extensions on the hosted app." },
  },
  {
    claim: "A stranger completes the whole flow in the hosted app.",
    status: "open",
    evidence: { kind: "none", reason: "The hosted stranger test has not been run." },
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
  return { contracts: { ...cipherraise.verification.contracts, ...openfour.verification.contracts } };
}

export function unmatchedSources({ cipherraise, openfour }: typeof import("../data/bsc-testnet.json")) {
  return [
    ["Flap launcher beacon", cipherraise.launcherBeacon],
    ["Flap vault beacon", cipherraise.vaultBeacon],
    ["OpenFour Core", openfour.core],
    ["OpenFour Registry", openfour.registry],
    ["OpenFour WBNB adapter", openfour.wbnbQuoteAdapter],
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
        title: spec.title,
        claim: spec.claim,
        status: spec.status,
        hashes: ev.keys.map((k) => txHashes[k]).filter((h): h is string => typeof h === "string"),
        note: ev.note,
      };
    }
    if (ev.kind === "verification") {
      const links = Object.values(verification?.contracts ?? {}).map((c) => ({
        label: `${c.contract} ${c.address}`,
        url: c.url,
      }));
      return { title: spec.title, claim: spec.claim, status: spec.status, hashes: [], links, note: ev.note };
    }
    if (ev.kind === "file") {
      return { claim: spec.claim, status: spec.status, hashes: [], path: ev.path, note: ev.note };
    }
    return { claim: spec.claim, status: spec.status, hashes: [], reason: ev.reason };
  });
}

/** Rules a ledger must keep. Returns one message per broken rule; an empty list means it holds. */
export function problems(rows: ProofRow[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.status === "testnet") {
      if (row.hashes.length === 0 && !row.links?.length) out.push(`"${row.claim}" says testnet but has no transaction hash`);
      for (const l of row.links ?? []) if (!/^https:\/\//.test(l.url)) out.push(`"${row.claim}" has a non-https link: ${l.url}`);
      for (const h of row.hashes) if (!HASH.test(h)) out.push(`"${row.claim}" has a malformed hash: ${h}`);
    }
    if (row.status === "tests" && !row.path) out.push(`"${row.claim}" says tests but names no file`);
    if (row.status === "open" && !row.reason) out.push(`"${row.claim}" is open but gives no reason`);
    if (row.status !== "testnet" && row.hashes.length > 0) out.push(`"${row.claim}" carries hashes but is not labelled testnet`);
  }
  return out;
}
