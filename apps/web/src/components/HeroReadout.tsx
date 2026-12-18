import { Odometer } from "./Odometer";
import { useChainBlock } from "../lib/use-chain-block";

/**
 * A small live readout in the corner of the hero: the latest BSC Testnet block height, read from the chain, rolling
 * forward as each block lands. It renders nothing until a real height arrives, so it never shows a made-up number.
 */
export function HeroReadout() {
  const block = useChainBlock();
  if (block === null) return null;

  return (
    <p className="hero-readout" data-testid="hero-readout">
      <span className="hero-readout__label">BSC Testnet, latest block</span>
      <span className="hero-readout__value num">
        <Odometer value={block} width={String(block).length} />
      </span>
    </p>
  );
}
