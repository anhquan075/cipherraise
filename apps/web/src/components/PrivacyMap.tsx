import { Lock, LockOpen } from "lucide-react";
import { formatUnits6 } from "../lib/zama";
import type { RaiseSnapshot } from "./RaiseStatus";

type Access = "locked" | "public";

interface Cell {
  key: string;
  access: Access;
  label: string;
  /** The real value when it is public; locked cells show a mask. */
  value?: string;
  why: string;
}

const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * Where the privacy is on this raise, cell by cell: what is locked and what any observer can read. Public values are
 * the page's own live reads; locked ones are masks, never numbers. Addresses are public, so the map says so.
 */
export function PrivacyMap({ data }: { data: RaiseSnapshot }) {
  const revealed = data.totalFinalized;
  const claimable = data.state === 4 && data.shareToken !== ZERO;
  const hasAuditor = data.auditor.toLowerCase() !== ZERO;

  // Public cells come first and locked cells second, so the two rows read as "anyone can see" and "nobody can see".
  const cells: Cell[] = [
    {
      key: "total",
      access: data.state === 0 ? "locked" : "public",
      label: "Pool total",
      value: revealed ? `${formatUnits6(data.revealedTotal)} ${data.quoteSymbol}` : "Not finalized",
      why: data.state === 0 ? "Sealed until the raise closes." : "Close authorizes public decryption, even if finalization stalls.",
    },
    {
      key: "wallets",
      access: "public",
      label: "Wallets that tried",
      value: data.contributorCount.toString(),
      why: "Addresses are visible on chain.",
    },
    ...(claimable
      ? ([{ key: "revenue", access: "public", label: "Total tax revenue", value: "Visible", why: "Synced to the vault in the open." }] satisfies Cell[])
      : []),
    {
      key: "amount",
      access: "locked",
      label: "Each wallet's amount",
      why: hasAuditor ? "Only that wallet and the auditor can read it." : "Only that wallet can read it.",
    },
    {
      key: "share",
      access: "locked",
      label: "Each wallet's token share",
      why: "Held as an encrypted balance.",
    },
    ...(claimable
      ? ([{ key: "dividend", access: "locked", label: "Each wallet's dividend", why: "Paid as an encrypted amount." }] satisfies Cell[])
      : []),
  ];

  return (
    <section className="privacy-map" aria-labelledby="privacy-map-title" data-testid="privacy-map">
      <header className="privacy-map__head">
        <h2 id="privacy-map-title" className="privacy-map__title">
          Who can see what
        </h2>
        <ul className="privacy-legend">
          <li>
            <Lock size={14} aria-hidden="true" />
            <span>Locked</span>
          </li>
          <li>
            <LockOpen size={14} aria-hidden="true" />
            <span>Public</span>
          </li>
        </ul>
      </header>

      <ul className="privacy-cells" data-count={cells.length}>
        {cells.map((cell) => (
          <li key={cell.key} className="privacy-cell" data-access={cell.access} data-testid={`privacy-cell-${cell.key}`}>
            <span className="privacy-cell__badge">
              {cell.access === "locked" ? <Lock size={14} aria-hidden="true" /> : <LockOpen size={14} aria-hidden="true" />}
              {cell.access === "locked" ? "Locked" : "Public"}
            </span>
            <span className="privacy-cell__label">{cell.label}</span>
            {cell.access === "locked" ? (
              <span className="privacy-cell__value privacy-cell__value--mask num">
                <span aria-hidden="true">••••••</span>
                <span className="visually-hidden">hidden</span>
              </span>
            ) : (
              <span className="privacy-cell__value num">{cell.value}</span>
            )}
            <span className="privacy-cell__why">{cell.why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
