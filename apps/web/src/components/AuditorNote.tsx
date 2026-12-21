import { Link } from "react-router-dom";
import { zeroAddress } from "viem";
import { addressUrl } from "../lib/contracts";

/**
 * Who, if anyone, can decrypt each wallet's amount in this raise, stated before a wallet sends. The creator can
 * name one auditor, when creating the raise; it cannot be changed afterwards. The auditor can read the amount credited to each wallet.
 * It is granted nothing on a wallet's token share or tax dividends, but it can calculate both (docs/limits.md).
 */
export function AuditorNote({ auditor, launcher, fork }: { auditor: `0x${string}`; launcher: `0x${string}`; fork: boolean }) {
  const named = auditor.toLowerCase() !== zeroAddress;

  return (
    <div className="notice-band stack-xs" data-testid="auditor-note" data-named={named}>
      <strong>Before you contribute</strong>
      {named ? (
        <>
          <p>
            You and the creator’s chosen auditor{" "}
            <a href={addressUrl(auditor)} target="_blank" rel="noreferrer" className="accent-link raise-mono">
              {auditor}
            </a>{" "}
            can decrypt your credited amount. The auditor can read every wallet’s credit and refund amount.
            It cannot directly decrypt shares or {fork ? "unused funds" : "dividends"} but can calculate both from your contribution and public figures.
          </p>
          <p className="meta-txt">
            <Link to={`/auditor/${launcher}`} className="accent-link">
              Open the auditor view
            </Link>
          </p>
        </>
      ) : (
        <p>No auditor was named. You can decrypt your credit. The creator has no special access to it.</p>
      )}
      <p className="meta-txt">
        Wallet addresses, timing, wrap and unwrap amounts, and the final total are public.
        In a small pool, others can subtract their own deposits to infer yours. One person can control several wallets.{" "}
        <Link className="accent-link" to="/visible">See what observers learn</Link>
      </p>
    </div>
  );
}
