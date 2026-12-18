/** What each design puts on chain, what an observer can read from it, and what that gives away, per lifecycle stage. */

export type StageKey = "contribute" | "overcap" | "close" | "claim" | "vault";
export type DesignKey = "plaintext" | "commitReveal" | "cipherRaise";

export interface DesignReading {
  calldata: string;
  visibility: string;
  leak: string;
}

export interface Stage {
  key: StageKey;
  /** Short name shown on the tab. */
  name: string;
  readings: Record<DesignKey, DesignReading>;
}

export interface Design {
  key: DesignKey;
  name: string;
  sub: string;
  /** Said in words as well as shown by the colour of the rule, so the standing never rests on colour alone. */
  verdict: string;
  tone: "bad" | "mixed" | "good";
}

/** The three designs, in the order they are compared. */
export const DESIGNS: Design[] = [
  { key: "plaintext", name: "Plaintext presale", sub: "Amounts in the clear", verdict: "Exposed", tone: "bad" },
  { key: "commitReveal", name: "Commit-reveal", sub: "ShadowFlap / SealedFlap", verdict: "Exposed at reveal", tone: "mixed" },
  { key: "cipherRaise", name: "CipherRaise", sub: "Zama FHE + Flap", verdict: "Amounts encrypted", tone: "good" },
];

export const STAGES: Stage[] = [
  {
    key: "contribute",
    name: "Contribute",
    readings: {
      plaintext: {
        calldata: "contribute{value: 1250 ether}()",
        visibility: "Exact amount emitted in Deposited(user, 1250e18)",
        leak: "Every observer copies whale size in mempool and historical logs.",
      },
      commitReveal: {
        calldata: "commit(keccak256(1250, salt)) with uniform deposit",
        visibility: "Deposit value or bond visible; reveal binds bidder",
        leak: "Commit hides until reveal; walk-away or non-reveal penalty limits UX.",
      },
      cipherRaise: {
        calldata: "cUSD.confidentialTransferAndCall(launcher, euint64_handle, zkProof)",
        visibility: "Addresses public; contribution amount encrypted on-chain",
        leak: "Observers see participation only, never exact deposit size.",
      },
    },
  },
  {
    key: "overcap",
    name: "Over-cap attempt",
    readings: {
      plaintext: {
        calldata: "Transaction reverts with CapExceeded()",
        visibility: "Revert reveals remaining room under wallet or hard cap",
        leak: "Probing binary-searches exact wallet balance and raise headroom.",
      },
      commitReveal: {
        calldata: "Checked only later during plaintext reveal phase",
        visibility: "Invalid bids lose or refund during reveal settlement",
        leak: "Out-of-bounds bid amounts become plaintext when revealed.",
      },
      cipherRaise: {
        calldata: "FHE.select(ok, next, prev) returns ebool(false) -> silent refund",
        visibility: "Transaction succeeds cleanly with zero revert and zero amount log",
        leak: "External observers cannot distinguish accepted vs capped deposits.",
      },
    },
  },
  {
    key: "close",
    name: "Close and reveal",
    readings: {
      plaintext: {
        calldata: "launch()",
        visibility: "Sum of all individual deposits stays public per wallet",
        leak: "Full distribution ledger stays permanently public.",
      },
      commitReveal: {
        calldata: "reveal(amount, salt) for every participant",
        visibility: "Every individual bid is disclosed plaintext on-chain",
        leak: "Zero post-sale confidentiality; clearing price reveals all bids.",
      },
      cipherRaise: {
        calldata: "finalize(plainTotal, kmsProof) after close()",
        visibility: "Only aggregate totalRaised becomes public for Flap pool liquidity",
        leak: "Individual contributions remain encrypted ciphertext handles.",
      },
    },
  },
  {
    key: "claim",
    name: "Share claim",
    readings: {
      plaintext: {
        calldata: "claim() -> IERC20.transfer(user, 312500000e18)",
        visibility: "Clear ERC-20 transfer event exposes exact share",
        leak: "Receiving wallet balance broadcasts exact allocation.",
      },
      commitReveal: {
        calldata: "Manual payout after plaintext auction clearing",
        visibility: "Allocation size visible in token transfer event",
        leak: "Stealth or main wallet balance remains traceable from bid.",
      },
      cipherRaise: {
        calldata: "claimTo(recipient) or claimToWithSig(...) -> cTOKEN encrypted transfer",
        visibility: "Addresses public; cTOKEN share stays encrypted until holder unwraps",
        leak: "Unwrapping the full share later discloses its size.",
      },
    },
  },
  {
    key: "vault",
    name: "Tax dividends",
    readings: {
      plaintext: {
        calldata: "CrowdVault.claim() -> BNB / quote transfer",
        visibility: "Payout reveals pro-rata share denominator",
        leak: "Single dividend claim immediately exposes original stake.",
      },
      commitReveal: {
        calldata: "Typically no post-launch encrypted tax vault integration",
        visibility: "Proceeds withdrawn plaintext to beneficiary",
        leak: "No confidential ongoing revenue stream.",
      },
      cipherRaise: {
        calldata: "CrowdTaxVault.claimTo / claimToWithSig -> encrypted cQUOTE transfer",
        visibility: "Addresses public; dividend sizes stay encrypted under Zama ACL",
        leak: "Sync counts are aggregate; individual dividends remain confidential.",
      },
    },
  },
];
