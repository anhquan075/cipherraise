export function QuoteMark({ token }: { token: "cUSD" | "cWBNB" }) {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" className="quote-mark"
      fill={token === "cUSD" ? "var(--color-success)" : "var(--color-accent)"}>
      <circle cx="16" cy="16" r="15.5" />
      <g fill="none" stroke="var(--color-accent-ink)" strokeWidth="1.6">
        <path d="M26.4 10a12 12 0 1 0 0 12" />
        {token === "cUSD" ? (
          <path strokeLinecap="round" strokeWidth="2"
            d="M20 11.8c-1-2.4-8-2.7-8 1 0 4.1 8 2.1 8 6.3 0 3.8-7 3.6-8.3.9M16 8v16" />
        ) : (
          <path stroke="none" fill="var(--color-accent-ink)"
            d="m16 7 5.5 5.5-2 2L16 11l-3.5 3.5-2-2ZM7 16l2-2 2 2-2 2Zm6.5 0 2.5-2.5 2.5 2.5-2.5 2.5Zm7.5 0 2-2 2 2-2 2Zm-10.5 3.5 2-2L16 21l3.5-3.5 2 2L16 25Z" />
        )}
      </g>
    </svg>
  );
}
