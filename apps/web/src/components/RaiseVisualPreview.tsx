import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";

interface RaiseVisualPreviewProps {
  target: "flap" | "fourmeme";
  name: string;
  symbol: string;
  quoteSymbol: string;
  minRaise: string;
  hardCap: string;
  walletCap: string;
  hasSalt?: boolean;
}

function parsePositive(raw: string): number {
  const n = Number(raw.trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Live visual token preview card + animated cap-ratio gauge for Create (Flap & Four.meme).
 * Turns raw numeric inputs into an at-a-glance launch preview.
 */
export function RaiseVisualPreview({
  target,
  name,
  symbol,
  quoteSymbol,
  minRaise,
  hardCap,
  walletCap,
  hasSalt,
}: RaiseVisualPreviewProps) {
  const cleanSymbol = symbol.trim() || "TOKEN";
  const cleanName = name.trim() || "Unnamed token";
  const monogram = cleanSymbol.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "CR";

  const minN = parsePositive(minRaise);
  const hardN = parsePositive(hardCap);
  const walletN = parsePositive(walletCap);

  const minPct = hardN > 0 ? Math.min(100, Math.max(0, Math.round((minN / hardN) * 100))) : 0;
  const walletPct = hardN > 0 ? Math.min(100, Math.max(0, Math.round((walletN / hardN) * 100))) : 0;

  return (
    <div className="token-preview" data-target={target}>
      <div className="token-preview__head">
        <div className="token-preview__badge num" aria-hidden="true">
          {monogram}
        </div>
        <div className="token-preview__id">
          <strong className="token-preview__name">{cleanName}</strong>
          <div className="token-preview__meta">
            <span className="num">${cleanSymbol}</span>
            <span className="token-preview__venue" data-target={target}>
              {target === "flap" ? (
                <>
                  <FlapMark className="target-pill-mark" /> Flap
                </>
              ) : (
                <>
                  <FourMemeMark className="target-pill-mark" /> Four.meme
                </>
              )}
            </span>
            {hasSalt && <span className="token-preview__vanity num">0x…7777</span>}
          </div>
        </div>
      </div>

      <div className="cap-gauge" aria-label="Raise cap ratios">
        <div className="cap-gauge__track">
          <div className="cap-gauge__min" style={{ transform: `scaleX(${minPct / 100})` }} />
          {walletPct > 0 && walletPct <= 100 && (
            <span
              className="cap-gauge__marker"
              style={{ left: `${walletPct}%` }}
              title={`Per-wallet cap: ${walletPct}% of hard cap`}
            />
          )}
        </div>
        <div className="cap-gauge__legend num">
          <span>
            <i className="cap-gauge__swatch cap-gauge__swatch--min" aria-hidden="true" />
            Min {minPct}%
          </span>
          <span>
            <i className="cap-gauge__swatch cap-gauge__swatch--wallet" aria-hidden="true" />
            Wallet {walletPct}%
          </span>
          <span>
            Cap {hardCap.trim() || "—"} {quoteSymbol}
          </span>
        </div>
      </div>
    </div>
  );
}
