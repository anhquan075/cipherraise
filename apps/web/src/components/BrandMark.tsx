import { useId } from "react";

/**
 * The CipherRaise mark: a block seen in three faces with a hollow centre that holds a sealed core. Hidden amounts sit
 * inside the block; the lime beam is the one thing that leaves it, the revealed total.
 * The faces carry the stack the raise runs on: gold for BNB Chain and Zama, teal for the exchange, lime for Flap.
 * These are colours only; none of those marks is reproduced. Fills come from the --color-* and --mark-* tokens.
 * `mono` draws the whole mark in currentColor for places that need a single tint.
 */
const HEX = "M128 20 L221.5 74 L221.5 182 L128 236 L34.5 182 L34.5 74 Z";
const HOLE = "M128 84 L166.1 106 L166.1 150 L128 172 L89.9 150 L89.9 106 Z";
const CORE = "M128 107 L146.2 117.5 L146.2 138.5 L128 149 L109.8 138.5 L109.8 117.5 Z";

export function BrandMark({ size = 24, className, mono = false }: { size?: number; className?: string; mono?: boolean }) {
  const maskId = `brand-mark-${useId().replace(/:/g, "")}`;
  const fill = (token: string) => (mono ? "currentColor" : token);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
        <rect width="256" height="256" fill="#000" />
        <path d={HEX} fill="#fff" />
        <path d={HOLE} fill="#000" />
        <path d="M34.5 74 L128 128 L221.5 74" stroke="#000" strokeWidth="8" fill="none" />
      </mask>
      <g mask={`url(#${maskId})`}>
        <path d="M128 20 L221.5 74 L128 128 L34.5 74 Z" fill={fill("var(--color-accent)")} />
        <path d="M34.5 74 L128 128 L128 236 L34.5 182 Z" fill={fill("var(--mark-amber)")} />
        <path d="M221.5 74 L221.5 182 L128 236 L128 128 Z" fill={fill("var(--mark-teal)")} />
        <path d="M128 160 V240" stroke={fill("var(--color-flap)")} strokeWidth="11" fill="none" />
      </g>
      <path d={CORE} fill={fill("var(--mark-violet)")} />
    </svg>
  );
}
