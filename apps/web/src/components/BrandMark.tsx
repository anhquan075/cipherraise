/** The wordmark repeats the cut corners and split R of the aperture mark. */
export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="visually-hidden">CipherRaise</span>
      <svg viewBox="0 0 161 26" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden="true">
        <path d="M16 3H6L2 7V16L6 20H16 M20 7V21.4 M20 1.6V4.6
          M26 26V8H34L37 11V17L34 20H26 M43 1.6V21.4 M43 8H51L54 11V21.4
          M70 20H63L60 17V11L63 8H68L71 11V14H60 M77 21.4V11L80 8H85" />
        <path stroke="var(--color-accent)" d="M90 21.4V3H101L104 6V10L101 13H94 M98 13L105 21
          M120 21.4V11L117 8H109 M120 13H112L109 16V18L111 20H120
          M126 7V21.4 M126 1.6V4.6 M142 8H134L132 10V12L134 14H140L142 16V18L140 20H132" />
        <path stroke="var(--color-accent)" d="M159 20H151L148 17V11L151 8H156L159 11V14H148" />
      </svg>
    </span>
  );
}

const C_VAULT = "M 82 28 L 206 28 L 178 56 L 94 56 L 56 94 L 56 162 L 94 200 L 118 200 L 118 228 L 82 228 L 28 174 L 28 82 Z";
const R_BOWL =
  "M 102 88 L 190 88 L 228 126 L 228 148 L 196 180 L 168 180 L 200 148 L 200 138 L 178 116 L 130 116 L 130 176 L 102 176 Z";
const R_KICK = "M 148 164 L 188 164 L 228 204 L 228 228 L 188 228 L 148 188 Z";

export function BrandMark({ size = 24, className, mono = false }: { size?: number; className?: string; mono?: boolean }) {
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
      <path d={C_VAULT} fill={fill("var(--color-ink)")} />
      <path d={R_BOWL} fill={fill("var(--color-accent)")} />
      <path d={R_KICK} fill={fill("var(--color-accent)")} />
    </svg>
  );
}
