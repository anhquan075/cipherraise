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

const VALID_AMOUNT = /^\d+(\.\d{1,6})?$/;

function parsePositiveAmount(raw: string): number | null {
  const t = raw.trim();
  if (!VALID_AMOUNT.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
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

  const minN = parsePositiveAmount(minRaise);
  const hardN = parsePositiveAmount(hardCap);
  const walletN = parsePositiveAmount(walletCap);

  const minRawPct = hardN && minN ? Math.round((minN / hardN) * 100) : null;
  const walletRawPct = hardN && walletN ? Math.round((walletN / hardN) * 100) : null;
  const minInvalid = minRawPct !== null && minN! > hardN!;
  const walletInvalid = walletRawPct !== null && walletN! > hardN!;
  const minFill = minRawPct !== null && !minInvalid ? Math.min(1, Math.max(0, minN! / hardN!)) : 0;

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
          <div className="cap-gauge__min" style={{ transform: `scaleX(${minFill})` }} />
          {walletRawPct !== null && !walletInvalid && (
            <span
              className="cap-gauge__marker"
              style={{ left: `${(walletN! / hardN!) * 100}%` }}
              title={`Per-wallet cap: ${walletRawPct}% of hard cap`}
            />
          )}
        </div>
        <div className="cap-gauge__legend num">
          <span data-invalid={minInvalid || undefined}>
            <i className="cap-gauge__swatch cap-gauge__swatch--min" aria-hidden="true" />
            Min {minRawPct === null ? "—" : minInvalid ? `${minRawPct}% (exceeds cap)` : `${minRawPct}%`}
          </span>
          <span data-invalid={walletInvalid || undefined}>
            <i className="cap-gauge__swatch cap-gauge__swatch--wallet" aria-hidden="true" />
            Wallet {walletRawPct === null ? "—" : walletInvalid ? `${walletRawPct}% (exceeds cap)` : `${walletRawPct}%`}
          </span>
          <span>
            Cap {hardN === null ? "—" : `${hardCap.trim()} ${quoteSymbol}`}
          </span>
        </div>
      </div>
    </div>
  );
}
