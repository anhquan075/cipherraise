import { useId } from "react";
import { PRICE_LEVEL_LIST, PRICE_LEVELS, formatPrice, poolAtLevel, priceAtLevel } from "../lib/price-limit";
import { formatUnits6 } from "../lib/zama";
import { Hint } from "./HintButton";

interface Terms {
  minRaise: bigint;
  hardCap: bigint;
  creatorBps: number;
}

/** Bars rise with the price. Their heights show the order only, because the lowest price is rarely near zero. */
const height = (level: number) => `${34 + (level * 66) / (PRICE_LEVELS - 1)}%`;

/**
 * The eight prices a raise can end at, as steps. With `onPick` the wallet chooses the highest one it accepts, and every
 * step it accepts lights up. Without it the ladder is a picture of the terms or of the price that was opened.
 */
export function PriceLadder({ terms, symbol, picked = null, final = null, onPick, disabled = false }: {
  terms: Terms;
  symbol: string;
  picked?: number | null;
  final?: number | null;
  onPick?: (level: number) => void;
  disabled?: boolean;
}) {
  const name = useId();
  const price = (level: number) => formatPrice(priceAtLevel(terms, level));
  const top = final ?? picked;
  const steps = PRICE_LEVEL_LIST.map((level) => ({
    level, lit: top !== null && level <= top, mark: level === final || undefined, style: { blockSize: height(level) },
  }));
  const ends = (unit: boolean) => (
    <div className="price-ladder__scale meta-txt num" aria-hidden="true">
      <span>{price(0)}</span>
      <span>{price(PRICE_LEVELS - 1)}{unit && ` ${symbol}`}</span>
    </div>
  );

  if (!onPick) {
    return (
      <div className="price-ladder" data-testid="price-ladder">
        <div className="price-ladder__steps" role="img"
          aria-label={`Eight possible prices, from ${price(0)} to ${price(PRICE_LEVELS - 1)} ${symbol} per million tokens.${final === null ? "" : ` Final price ${price(final)}.`}`}>
          {steps.map(({ level, lit, mark, style }) => <span key={level} style={style} data-lit={lit} data-final={mark} />)}
        </div>
        {ends(true)}
      </div>
    );
  }
  return (
    <fieldset className="price-ladder" data-testid="price-ladder" disabled={disabled} aria-label="Highest price you would pay">
      <p className="price-ladder__value num with-hint" aria-live="polite">
        {picked === null ? "Pick one" : <>{price(picked)} <span>{symbol} per million tokens</span></>}
        <Hint label="About your highest price">
          Everyone who gets tokens pays the same final price, often less than their limit. If the final price is above
          yours, all your money comes back. Only you can read your limit.
        </Hint>
      </p>
      <div className="price-ladder__steps">
        {steps.map(({ level, lit, style }) => (
          <label key={level} data-lit={lit}>
            <input type="radio" name={name} value={level} checked={picked === level} onChange={() => onPick(level)}
              aria-label={`${price(level)} ${symbol} per million tokens`} title={`Pool ${formatUnits6(poolAtLevel(terms, level))} ${symbol}`} />
            <span style={style} aria-hidden="true" />
          </label>
        ))}
      </div>
      {ends(false)}
    </fieldset>
  );
}
