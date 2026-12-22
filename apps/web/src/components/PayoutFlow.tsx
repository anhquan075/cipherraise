import { holdersOf, type FlapRun } from "../lib/flap-demo";

// Adapted from Podie's ScrollX UI Radial Flow. Use one SVG coordinate system
// so the paths stay attached to their labels without measuring the DOM.
export function PayoutFlow({ run }: { run: FlapRun }) {
  const holders = holdersOf(run);
  const center = 84;
  const x = 270;
  const controlX = x - (x - center) * 0.75;
  return (
    <svg viewBox="0 0 410 168" aria-hidden="true" className="payout-flow num">
      {holders.map(({ label, matched }, i) => {
        const y = center + (i - (holders.length - 1) / 2) * 34;
        const path = `M ${x} ${y} Q ${controlX} ${y} ${center} ${center}`;
        return (
          <g key={label} data-passed={matched}>
            <path d={path} fill="none" stroke="var(--accent-border)" />
            <path d={path} fill="none" pathLength="1" stroke="currentColor" className="payout-trace"
              style={{ animationDelay: `${i * 65}ms` }} />
            <circle cx={x} cy={y} r="3" fill="currentColor" />
            <text x={x + 14} y={y + 5} fill="var(--color-ink)">Wallet {label}</text>
            {matched && <path d={`M 386 ${y} l 4 4 8 -9`} fill="none" stroke="var(--color-success)" strokeWidth="2" />}
          </g>
        );
      })}
      <circle cx={center} cy={center} r="72" fill="var(--color-paper-2)" stroke="var(--accent-border)" />
      <circle cx={center} cy={center} r="66" stroke="currentColor" strokeWidth="4" fill="none"
        pathLength="100" strokeDasharray="0.5 1.5" />
      <text x={center} y="87" textAnchor="middle" fill="currentColor" fontSize="38">{holders.filter(holder => holder.matched).length}/{holders.length}</text>
      <text x={center} y="109" textAnchor="middle" fill="var(--color-ink-2)" fontSize="13">Local checks</text>
    </svg>
  );
}
