import { Link } from "react-router-dom";
import { zeroAddress } from "viem";
import { addressUrl } from "../lib/contracts";
import { DetailRows } from "./DetailRows";
import { Eye, Users } from "lucide-react";
import { FactStrip } from "./FactStrip";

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
      <DetailRows rows={named ? [
        ["Named auditor", <a href={addressUrl(auditor)} target="_blank" rel="noreferrer" className="accent-link raise-mono">
          {auditor}
        </a>],
        ["You", "Can decrypt your own credit and refund"],
        ["Auditor", "Can decrypt every wallet’s credit and refund amount"],
        ["Shares + " + (fork ? "returns" : "dividends"), "No direct auditor access. The auditor can calculate both from your contribution and public figures."],
      ] : [
        ["You", "Can decrypt your own credit and refund"],
        ["Auditor", "No auditor was named. The creator has no special access."],
      ]} />
      <FactStrip label="Public exposure" items={[
        [Eye, "Public: addresses, timing, wrap and unwrap amounts, final total"],
        [Users, "Small pools: others can subtract their own deposits to infer yours. One person can control several wallets."],
      ]} />
      <div className="row-wrap meta-txt">
        {named && <Link to={`/auditor/${launcher}`} className="accent-link">Open the auditor view</Link>}
        <Link className="accent-link" to="/visible">See what observers learn</Link>
      </div>
    </div>
  );
}
