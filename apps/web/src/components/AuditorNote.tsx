import { Link } from "react-router-dom";
import { zeroAddress } from "viem";
import { addressUrl } from "../lib/contracts";

/**
 * Who, if anyone, can decrypt each wallet's amount in this raise, stated before a wallet sends. The creator can
 * name one auditor, when creating the raise; it cannot be changed afterwards. The auditor can read the amount credited to each wallet.
 * It is granted nothing on a wallet's token share or tax dividends, but it can calculate both (docs/limits.md).
 */
export function AuditorNote({ auditor, launcher }: { auditor: `0x${string}`; launcher: `0x${string}` }) {
  const named = auditor.toLowerCase() !== zeroAddress;

  return (
    <div className="notice-band stack-xs" data-testid="auditor-note" data-named={named}>
      {named ? (
        <>
          <p>
            Auditor{" "}
            <a href={addressUrl(auditor)} target="_blank" rel="noreferrer" className="accent-link raise-mono">
              {auditor}
            </a>{" "}
            can decrypt what every wallet contributes, including yours. It is not granted your token share or your tax
            dividends, but it can calculate both from your contribution and public figures (the revealed total and the vault's revenue).
          </p>
          <p className="meta-txt">
            <Link to={`/auditor/${launcher}`} className="accent-link">
              Open the auditor view
            </Link>
          </p>
        </>
      ) : (
        <p>No auditor was named, so only you can decrypt your amount.</p>
      )}
    </div>
  );
}
