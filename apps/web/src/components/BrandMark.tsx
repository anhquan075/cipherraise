/**
 * The CipherRaise mark (Split Aperture CR): a chamfered 45° C vault shell framing an open-channel cryptographic R
 * with a detached 45° bevel kick. The outer C shell sits in crisp ink (--color-ink) while the sealed inner R carries
 * the primary surgical ice-cyan signal (--color-accent).
 * `mono` renders the entire mark in currentColor for single-colour contexts.
 */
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
