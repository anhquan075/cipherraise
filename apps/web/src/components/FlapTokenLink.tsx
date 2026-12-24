import { flapTokenUrl } from "../lib/flap-demo";
import { FlapMark } from "./FlapMark";

/** Opens a launched token's page on Flap. */
export function FlapTokenLink({ token, symbol }: { token: string; symbol: string }) {
  return (
    <a href={flapTokenUrl(token)} target="_blank" rel="noreferrer" className="accent-link flap-link" aria-label={`${symbol} on Flap`}>
      <FlapMark className="flap-link__mark" />
      Flap
    </a>
  );
}
