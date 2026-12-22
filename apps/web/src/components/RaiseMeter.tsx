import { formatUnits6 } from "../lib/zama";

/**
 * Where the revealed pool total sits between zero, the minimum raise and the hard cap. It is drawn only once the
 * total has been revealed: before that the figure is sealed, and a bar would imply a number nobody can read.
 */
export function RaiseMeter({
  total,
  minRaise,
  hardCap,
  symbol,
}: {
  total: bigint;
  minRaise: bigint;
  hardCap: bigint;
  symbol: string;
}) {
  if (hardCap <= 0n) return null;
  const share = (value: bigint) => Math.min(1, Math.max(0, Number(value) / Number(hardCap)));
  const met = total >= minRaise;
  const text = `${formatUnits6(total)} ${symbol} revealed. Minimum ${formatUnits6(minRaise)}, hard cap ${formatUnits6(hardCap)}.`;

  return (
    <div className="raise-meter" data-testid="raise-meter">
      <div className="raise-meter__track" role="img" aria-label={text}>
        <span className="raise-meter__fill" data-met={met} style={{ transform: `scaleX(${share(total)})` }} />
        <span className="raise-meter__tick" style={{ insetInlineStart: `${share(minRaise) * 100}%` }} />
      </div>
      <div className="raise-meter__scale meta-txt num">
        <span>Min {formatUnits6(minRaise)}</span>
        <span className="raise-meter__verdict" data-met={met}>
          {total > hardCap ? "Cap filled" : met ? "Minimum met" : "Under the minimum"}
        </span>
        <span>Cap {formatUnits6(hardCap)}</span>
      </div>
    </div>
  );
}
