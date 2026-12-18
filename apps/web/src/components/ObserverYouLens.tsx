import { shortHex } from "../lib/contracts";

export interface LensRow {
  label: string;
  /** The amount the wallet itself can read, or null while it is still sealed. */
  value: string | null;
}

/**
 * One wallet as two readers see it. The observer column is what the chain holds: the address in the clear and every
 * amount as a redacted run. The wallet column is what the wallet reads after it decrypts. The address stays public
 * in both, so this shows hidden amounts, never an anonymous wallet.
 */
export function ObserverYouLens({
  address,
  rows,
  idleHint,
  youLabel = "You",
}: {
  address?: string;
  rows: LensRow[];
  idleHint: string;
  youLabel?: string;
}) {
  return (
    <div className="lens">
      <div className="lens__who">
        {address ? (
          <>
            <span className="raise-mono">{shortHex(address)}</span>
            <span className="lens__tag">Address is public</span>
          </>
        ) : (
          <span className="meta-txt">{idleHint}</span>
        )}
      </div>

      <div className="lens__grid" role="table" aria-label="What an observer sees and what the wallet sees">
        <div className="lens__row lens__row--head" role="row">
          <span role="columnheader" />
          <span role="columnheader" className="meta-txt">Observer</span>
          <span role="columnheader" className="meta-txt">{youLabel}</span>
        </div>
        {rows.map((row) => (
          <div className="lens__row" role="row" key={row.label}>
            <span role="rowheader" className="label-txt">{row.label}</span>
            <span role="cell" className="lens__bar" aria-label="Sealed" />
            <span role="cell" className="lens__val num" data-open={row.value !== null}>
              {row.value !== null ? row.value : address ? "Sealed" : "\u2014"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
