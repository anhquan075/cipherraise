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
  why?: string;
}

const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * Where the privacy is on this raise, cell by cell: what is locked and what any observer can read. Public values are
 * the page's own live reads; locked ones are masks, never numbers. Addresses are public, so the map says so.
 */
export function PrivacyMap({ data }: { data: RaiseSnapshot }) {
  const revealed = data.totalFinalized;
  const sealed = data.state === 0 || data.state === 5 || data.totalSealed;
  const hasVault = data.state === 4 && data.taxVault !== ZERO;
  const hasAuditor = data.auditor.toLowerCase() !== ZERO;

  const cells: Cell[] = [
    {
      key: "total",
      access: sealed ? "locked" : "public",
      label: data.priced ? "Final demand" : "Total raised",
      value: revealed ? `${formatUnits6(data.revealedTotal)} ${data.quoteSymbol}` : "Not finalized",
      why: data.priced && !data.totalSealed ? "The total never opens." : data.totalSealed ? "Never opened. The raise failed." : data.state === 0 ? (data.sealsFailures ? "Opens only if the raise succeeds." : "Sealed until close.") : data.state === 5 ? "Sealed until minimum crowd is confirmed." : revealed ? (data.revealedTotal > data.hardCap ? "The pool takes the cap. The rest goes back." : undefined) : data.sealsFailures ? "The close opens the total, or a zero if the raise failed." : "Publicly decryptable after close.",
    },
    {
      key: "wallets",
      access: "public",
      label: "Wallets that tried",
      value: data.contributorCount.toString(),
      why: "Addresses are public.",
    },
    ...(hasVault
      ? ([{ key: "revenue", access: "public", label: "Total tax revenue", value: "Visible" }] satisfies Cell[])
      : []),
    {
      key: "amount",
      access: "locked",
      label: "Deposit",
      why: hasAuditor ? "Wallet and named auditor" : "Wallet only",
    },
    ...(data.priced
      ? ([{ key: "limit", access: "locked", label: "Highest price"}] satisfies Cell[])
      : []),
    {
      key: "share",
      access: "locked",
      label: "Token share",
    },
    ...(hasVault
      ? ([{ key: "dividend", access: "locked", label: "Dividend" }] satisfies Cell[])
      : []),
  ];

  return (
    <section className="privacy-map" aria-labelledby="privacy-map-title" data-testid="privacy-map">
      <header className="privacy-map__head">
        <h2 id="privacy-map-title" className="privacy-map__title">
          Who can see what
        </h2>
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
                <span className="cipher-mask" aria-hidden="true" />
                <span className="visually-hidden">hidden</span>
              </span>
            ) : (
              <span className="privacy-cell__value num">{cell.value}</span>
            )}
            {cell.why && <span className="privacy-cell__why">{cell.why}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
