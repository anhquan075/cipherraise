import { addressUrl, tokenUrl } from "../lib/contracts";

/** BscScan pages for a token on our OpenFour fork. Four.meme has no page for these tokens. `short` is for tight rows. */
export function ForkTokenLinks({ token, pool, symbol, short = false }: { token: string; pool?: string; symbol: string; short?: boolean }) {
  const link = (href: string, brief: string, name: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="accent-link" aria-label={short ? name : undefined}>{short ? brief : name}</a>
  );
  return (
    <>
      {link(tokenUrl(token), "Token", `${symbol} token on BscScan`)}
      {pool && link(addressUrl(pool), "Pool", `${symbol} pool on BscScan`)}
    </>
  );
}
