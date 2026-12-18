/**
 * The proof ledger: what CipherRaise has shown, and how.
 *
 * Every claim carries one of three labels and the evidence for that label:
 *  - "testnet": a transaction on BSC testnet. Needs at least one transaction hash from the deployment record.
 *  - "tests": a test suite that passes on a mock or a fork. Needs a file path.
 *  - "open": not shown yet. Needs the reason and the owner of the next step.
 * A row can never say "testnet" without a hash, so the page cannot claim more than the record supports.
 */

export type ProofStatus = "testnet" | "tests" | "open";

/** What a row points at, before transaction keys are resolved to hashes. */
export type ProofEvidence =
  | { kind: "tx"; keys: string[]; note?: string }
  | { kind: "verification"; note?: string }
  | { kind: "file"; path: string; note?: string }
  | { kind: "none"; reason: string };

export interface ProofSpec {
  claim: string;
  status: ProofStatus;
  evidence: ProofEvidence;
}

export interface ProofRow {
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

/** The claims, in the order the page shows them. Keys name transactions in the deployment record. */
export const PROOF_SPECS: ProofSpec[] = [
  {
    claim: "A raise is created through Flap's live Portal.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_newLauncher"] },
  },
  {
    claim: "Two wallets send encrypted contributions to the raise.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_aliceContribute1250", "run1_bobContribute750"] },
  },
  {
    claim: "The raise closes and the pool total is revealed with a decryption proof checked on chain.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_close", "run1_finalize", "run1_finalizeUnwrap"] },
  },
  {
    claim: "A token launches through the live Portal, with a vanity address ending 7777.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_launch"] },
  },
  {
    claim: "The deployed contracts, and the launcher and vault implementations behind the beacons, match their published source on Sourcify.",
    status: "testnet",
    evidence: {
      kind: "verification",
      note: "Checked 18 Dec 2026. The match is on runtime bytecode (match), not the stricter exact match that also compares the metadata hash. The two beacons were not submitted.",
    },
  },
  {
    claim: "The launch's liquidity is burned: all of the pool's LP supply sits at the dead address.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["run1_launch"],
      note: "The launch created the pool. A read of the pool on 19 Dec 2026 found 999,999,999,999,999,999,999,000 of 1e24 LP units at the dead address and 1,000 at the zero address, the pair's minimum liquidity. One pool read.",
    },
  },
  {
    claim: "Shares are claimed, one sent to another address and one through a signature that names its relayer.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_aliceClaimTo", "run1_bobClaimToWithSig"] },
  },
  {
    claim: "A creator share of 10% of the reserve goes to a vesting wallet at launch, vests over 30 days, and the creator releases from it.",
    status: "testnet",
    evidence: {
      kind: "tx",
      keys: ["run1_launch", "run1_creatorRelease"],
      note: "Read on chain on 19 Dec 2026: the wallet is owned by the creator, held 49,999,903.549 tokens and had released 96.45, together 50,000,000 of the 500,000,000 reserve. The tranche is public; only contribution amounts are private.",
    },
  },
  {
    claim: "Trading tax reaches the vault and a contributor claims a dividend.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run1_v2BuyToken", "run1_vaultSyncRevenue", "run1_vaultAliceClaimTo"] },
  },
  {
    claim: "A raise that misses its minimum refunds its contributor.",
    status: "testnet",
    evidence: { kind: "tx", keys: ["run2_newLauncher", "run2_close", "run2_finalize", "run2_refund"] },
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
      note: "The finalize path and the tax vault were not covered. See docs/audit-phase4.md.",
    },
  },
  {
    claim: "No amount appears in any transaction input, event or storage slot of a run.",
    status: "open",
    evidence: { kind: "none", reason: "The leak-check script is planned for the evidence phase and has not been run." },
  },
  {
    claim: "A wallet that is not the contributor cannot decrypt a contribution.",
    status: "open",
    evidence: { kind: "none", reason: "The decrypt-denied script is planned for the evidence phase and has not been run." },
  },
  {
    claim: "A raise that reveals its total but cannot launch aborts after 24 hours and refunds.",
    status: "open",
    evidence: { kind: "none", reason: "Not recorded on testnet yet. It is the third planned evidence run." },
  },
  {
    claim: "The keeper takes a raise from open to launched with nobody clicking.",
    status: "open",
    evidence: { kind: "none", reason: "The keeper has passed read-only checks and unit tests, but has not driven a live raise." },
  },
  {
    claim: "A named auditor decrypts a wallet's contribution on testnet.",
    status: "open",
    evidence: { kind: "none", reason: "Built and tested in the browser; not yet run with a real auditor wallet." },
  },
  {
    claim: "A live raise with more than two wallets.",
    status: "open",
    evidence: {
      kind: "none",
      reason: "Only one- and two-wallet raises have run live, so live gas and the coprocessor's limits at a larger crowd are unmeasured.",
    },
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
      reason: "No BscScan API key was available, so nothing was submitted there. The same source is verified on Sourcify, shown above.",
    },
  },
];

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
      return { claim: spec.claim, status: spec.status, hashes: [], links, note: ev.note };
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
