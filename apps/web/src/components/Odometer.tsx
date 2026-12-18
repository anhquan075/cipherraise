import { useEffect, useState } from "react";

/**
 * Rolling-digit counter. Each digit is a column of 0 to 9 slid into place, so a changing number rolls like an
 * odometer. Columns are keyed from the right, so a digit keeps its column as the number grows.
 *
 * Ported to plain CSS from the odometer in the "Ticket Stub Footer" component by kedhareswer, retrieved through
 * PODIE (https://podie.dev/components/kedhareswer--ticket-stub-footer). The author's repository README states
 * "Free to view, copy, and adapt unless a folder says otherwise. Attribution appreciated." Only the odometer idea
 * and its column-strip technique are used; the rest of that component is not included.
 */

const STRIP = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

interface OdometerProps {
  /** The number to roll to. Negative, fractional or non-finite values are shown as zero or floored. */
  value: number;
  /** Minimum digit columns, so the counter keeps its width while rolling up from zero. */
  width?: number;
  /** Digits after the decimal point. The value is truncated, not rounded, to this many places. */
  decimals?: number;
  className?: string;
}

interface Cell {
  key: string;
  digit: number | null;
  glyph: string;
  leading: boolean;
}

/** Lay out the columns for a number held in minor units, padded to `cols` digits, with a point and commas. */
function layout(shown: number, cols: number, decimals: number): Cell[] {
  const digits = String(shown).padStart(cols, "0");
  const liveInteger = Math.max(1, String(shown).length - decimals);
  const cells: Cell[] = [];
  for (let i = 0; i < digits.length; i += 1) {
    const fromRight = digits.length - 1 - i;
    const leading = fromRight >= decimals + liveInteger;
    cells.push({ key: `d${fromRight}`, digit: Number(digits[i]), glyph: digits[i], leading });
    if (decimals > 0 && fromRight === decimals) {
      cells.push({ key: `p${fromRight}`, digit: null, glyph: ".", leading });
    } else if (fromRight > decimals && (fromRight - decimals) % 3 === 0) {
      cells.push({ key: `c${fromRight}`, digit: null, glyph: ",", leading });
    }
  }
  return cells;
}

export function Odometer({ value, width = 0, decimals = 0, className }: OdometerProps) {
  const scale = 10 ** decimals;
  const target = Number.isFinite(value) && value > 0 ? Math.floor(value * scale + 1e-9) : 0;
  const cols = Math.max(width, String(target).length, decimals + 1);
  const [shown, setShown] = useState(0);

  // Mount at zero, then move to the target after the first paint so the columns have something to roll from.
  useEffect(() => {
    const id = window.setTimeout(() => setShown(target), 60);
    return () => window.clearTimeout(id);
  }, [target]);

  return (
    <span className={className ? `odo ${className}` : "odo"}>
      <span className="visually-hidden">
        {(target / scale).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      </span>
      <span className="odo__cells" aria-hidden="true">
        {layout(shown, cols, decimals).map((cell) =>
          cell.digit === null ? (
            <span key={cell.key} className="odo__sep" data-lead={cell.leading ? "true" : undefined}>
              {cell.glyph}
            </span>
          ) : (
            <span key={cell.key} className="odo__digit" data-lead={cell.leading ? "true" : undefined}>
              <span className="odo__strip" style={{ transform: `translateY(${-cell.digit * 10}%)` }}>
                {STRIP.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ),
        )}
      </span>
    </span>
  );
}
