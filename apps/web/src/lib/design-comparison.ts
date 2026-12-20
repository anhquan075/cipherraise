export type StageKey = "contribute" | "overcap" | "close" | "claim" | "vault";

export const DESIGNS = [
  { key: "plaintext", name: "Public presale" },
  { key: "commitReveal", name: "Commit-reveal" },
  { key: "cipherRaise", name: "CipherRaise" },
] as const;

interface Reading {
  outcome: string;
  visibility: string;
  calldata: string;
}

export const STAGES: {
  key: StageKey;
  name: string;
  question: string;
  readings: Record<(typeof DESIGNS)[number]["key"], Reading>;
}[] = [
  {
    key: "contribute",
    name: "Deposit",
    question: "Can people see how much I put in?",
    readings: {
      plaintext: {
        outcome: "Immediately",
        visibility: "The transaction shows your wallet and the exact amount.",
        calldata: "contribute{value: 1250 ether}()",
      },
      commitReveal: {
        outcome: "At reveal",
        visibility: "Everyone posts the same deposit. Your bid becomes public later.",
        calldata: "commit(keccak256(1250, salt)) with uniform deposit",
      },
      cipherRaise: {
        outcome: "Amount encrypted",
        visibility: "People see your wallet and when you paid, but not the amount.",
        calldata: "cUSD.confidentialTransferAndCall(launcher, euint64_handle, zkProof)",
      },
    },
  },
  {
    key: "overcap",
    name: "Cap",
    question: "Can someone tell if I went over the limit?",
    readings: {
      plaintext: {
        outcome: "Visible failure",
        visibility: "The failed transaction shows that the deposit exceeded the cap.",
        calldata: "Transaction reverts with CapExceeded()",
      },
      commitReveal: {
        outcome: "Visible at reveal",
        visibility: "The public bid can be compared with the cap.",
        calldata: "Checked during reveal(amount, salt)",
      },
      cipherRaise: {
        outcome: "Same receipt",
        visibility: "Both transfers look successful. Check your private balance to see if yours counted.",
        calldata: "FHE.select(ok, next, prev) -> return excess transfer in full",
      },
    },
  },
  {
    key: "close",
    name: "Close",
    question: "What becomes public when the raise closes?",
    readings: {
      plaintext: {
        outcome: "Every deposit",
        visibility: "Anyone can add up the deposits from each wallet.",
        calldata: "launch()",
      },
      commitReveal: {
        outcome: "Revealed bids",
        visibility: "Each participant publishes their bid to settle the sale.",
        calldata: "reveal(amount, salt) for every participant",
      },
      cipherRaise: {
        outcome: "Pool total",
        visibility: "Individual deposits stay encrypted. In a small pool, others may infer yours.",
        calldata: "finalize(plainTotal, kmsProof) after close()",
      },
    },
  },
  {
    key: "claim",
    name: "Shares",
    question: "Can people see how many tokens I received?",
    readings: {
      plaintext: {
        outcome: "Public transfer",
        visibility: "The transfer lists your wallet and token amount.",
        calldata: "claim() -> IERC20.transfer(user, 312500000e18)",
      },
      commitReveal: {
        outcome: "Public payout",
        visibility: "The token transfer shows your allocation after settlement.",
        calldata: "Manual payout after auction clearing",
      },
      cipherRaise: {
        outcome: "Share encrypted",
        visibility: "Your recipient address is public. Unwrapping the full share reveals its size.",
        calldata: "claimTo(recipient) or claimToWithSig(...) -> encrypted cTOKEN",
      },
    },
  },
  {
    key: "vault",
    name: "Tax",
    question: "Who can see my dividend from trading fees?",
    readings: {
      plaintext: {
        outcome: "Anyone",
        visibility: "A public payout can give away your share of the pool.",
        calldata: "CrowdVault.claim() -> public transfer",
      },
      commitReveal: {
        outcome: "Anyone",
        visibility: "Hiding the original bid does not hide a later public payout.",
        calldata: "No encrypted dividend vault in this example",
      },
      cipherRaise: {
        outcome: "Payout encrypted",
        visibility: "The vault total and wallet addresses are public. Your dividend amount stays encrypted.",
        calldata: "CrowdTaxVault.claimTo / claimToWithSig -> encrypted cQUOTE transfer",
      },
    },
  },
];
