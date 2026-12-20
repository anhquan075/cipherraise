import { useId, type ReactNode } from "react";
import { BrandMark } from "./BrandMark";

const PLATE = "M0 -58 99 -6 99 6 0 58 -99 6 -99 -6Z";
const LANES = [-2, -1, 0, 1, 2];

/** An exploded chip, with the current operation engraved on the top plate. */
export function SignalCore({ children, hero = false }: { children?: ReactNode; hero?: boolean }) {
  const id = useId();
  return (
    <svg className="signal-core" viewBox={hero ? "-189 -155 378 310" : "-270 -125 540 250"} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-gold`}>
          <stop stopColor="#946017" />
          <stop offset=".26" stopColor="#ffe9a5" />
          <stop offset=".49" stopColor="#c38726" />
          <stop offset=".5" stopColor="#fff3bc" />
          <stop offset=".8" stopColor="#dea036" />
          <stop offset="1" stopColor="#70460a" />
        </linearGradient>
        <linearGradient id={`${id}-face`} x2=".8" y2=".9">
          <stop stopColor="#61451a" />
          <stop offset=".46" stopColor="#21190c" />
          <stop offset=".7" stopColor="#110e09" />
          <stop offset="1" stopColor="#39270f" />
        </linearGradient>
        <radialGradient id={`${id}-light`}>
          <stop stopColor="#ffdf78" stopOpacity=".94" />
          <stop offset=".48" stopColor="#ffb11a" stopOpacity=".36" />
          <stop offset="1" stopColor="#d08712" stopOpacity="0" />
        </radialGradient>
        <pattern id={`${id}-grid`} width="36" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 10 18 0 36 10 18 20Z" fill="none" stroke="currentColor" opacity=".1" />
          <circle cx="18" r="1" fill="currentColor" opacity=".32" />
        </pattern>
      </defs>
      <rect x="-270" y="-155" width="540" height="310" fill={`url(#${id}-grid)`} />
      {hero && (
        <g stroke="currentColor" fill="none" transform="translate(0 34) scale(1 .55)">
          <circle r="138" strokeDasharray=".5 3" strokeWidth="9" />
          <circle r="148" opacity=".6" />
          <circle r="156" strokeDasharray="40 12 1 12" strokeWidth="2" />
          <circle r="196" strokeDasharray="1 5" opacity=".7" />
          <circle r="201" opacity=".36" />
        </g>
      )}
      {LANES.map(i => {
        const y = i * 12;
        const d = `M-270 ${y * 2}h92l50 ${-y}H128l50 ${y}h92`;
        return (
          <g key={i} fill="none" stroke="currentColor">
            <path d={d} opacity=".35" />
            <path className="signal-core__pulse" d={d} pathLength="100" strokeWidth="2"
              strokeDasharray="5 95" style={{ animationDelay: `${-(i + 2) * .77}s` }} />
            <circle cx="-178" cy={y * 2} r="3" fill="var(--color-paper)" />
            <circle cx="178" cy={y * 2} r="3" fill="var(--color-paper)" />
          </g>
        );
      })}
      {(hero ? [40, -6, -55] : [38, 6, -30]).map((y, i) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <ellipse rx="156" ry="79" fill={`url(#${id}-light)`} />
          <path d={PLATE} transform="translate(0 12)" fill="#191308" stroke={`url(#${id}-gold)`} />
          <path d={PLATE} transform="translate(0 9)" fill={`url(#${id}-face)`} stroke="currentColor" strokeDasharray="1 3" strokeWidth="5" />
          <path d={PLATE} transform="translate(0 5)" fill={`url(#${id}-gold)`} />
          <path d={PLATE} stroke={`url(#${id}-gold)`} strokeWidth="2" fill={`url(#${id}-face)`} />
          <path d={PLATE} transform="scale(.88)" fill="none" stroke="currentColor" opacity=".5" />
          <path d={PLATE} transform="scale(.82)" fill="none" stroke="currentColor" strokeDasharray="1 3" opacity=".55" />
          {i === 2 && (
            <g transform="matrix(.91 .49 -.91 .49 0 0) translate(-28 -28)">
              {children ?? <BrandMark size={56} mono />}
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}
