import { Link } from "react-router-dom";
import { zeroAddress } from "viem";
import { addressUrl } from "../lib/contracts";
import { DetailRows } from "./DetailRows";
import { Eye, Users } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { Hint } from "./HintButton";

/**
 * Who, if anyone, can decrypt each wallet's amount in this raise, stated before a wallet sends. The creator can
 * name one auditor, when creating the raise; it cannot be changed afterwards. The auditor can read the amount credited to each wallet.
 * It is granted nothing on a wallet's token share or tax dividends, but it can calculate both (docs/limits.md).
 */
export function AuditorNote({ auditor, launcher, fork, priced }: { auditor: `0x${string}`; launcher: `0x${string}`; fork: boolean; priced: boolean }) {
  const named = auditor.toLowerCase() !== zeroAddress;

  return (
    <div className="notice-band stack-xs" data-testid="auditor-note" data-named={named}>
      <strong>Before you contribute</strong>
      <DetailRows rows={named ? [
        ["Named auditor", <a href={addressUrl(auditor)} target="_blank" rel="noreferrer" className="accent-link raise-mono">
          {auditor}
        </a>],
        ["You", "Read your own amounts"],
        ["Auditor", <span className="with-hint">Reads every wallet’s amounts<Hint label="About the auditor">
          {priced
            ? "The auditor can decrypt every wallet’s amount, never its highest price. In a small raise it can still work out who bought from the published demand."
            : <>The auditor can decrypt every wallet’s credit and refund. It cannot open shares or {fork ? "returns" : "dividends"}, but it can calculate both from your
              contribution and public figures.</>}
        </Hint></span>],
      ] : [
        ["You", "Read your own amounts"],
        ["Auditor", <span className="with-hint">None<Hint label="About the auditor">No auditor was named. The creator has no special access.</Hint></span>],
      ]} />
      <FactStrip label="Public exposure" items={[
        [Eye, <span className="with-hint">Your address is public<Hint label="About what is public">Addresses, timing, wrap and unwrap amounts, and the {priced ? "final price with the demand at it" : "final total"} are public.</Hint></span>],
        [Users, <span className="with-hint">A small pool can reveal you<Hint label="About small pools">Others can subtract their own deposits from the total to infer yours. One person can control several wallets.</Hint></span>],
      ]} />
      <div className="row-wrap meta-txt">
        {named && <Link to={`/auditor/${launcher}`} className="accent-link">Open the auditor view</Link>}
        <Link className="accent-link" to="/visible">See what observers learn</Link>
      </div>
    </div>
  );
}
