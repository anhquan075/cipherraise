import { useEffect, useState } from "react";
import { watchBlockNumber } from "viem/actions";
import { bscTestnet } from "wagmi/chains";
import { wagmiConfig } from "./wagmi";

/**
 * The latest BSC Testnet block height, read straight from the public RPC. Returns null until the first answer, and
 * stays null if the RPC cannot be reached, so a caller never shows a number that was not read from the chain.
 * Polling stops while the tab is hidden and resumes with a fresh read when it comes back.
 */
export function useChainBlock(): number | null {
  const [block, setBlock] = useState<number | null>(null);

  useEffect(() => {
    const client = wagmiConfig.getClient({ chainId: bscTestnet.id });
    let unwatch: (() => void) | null = null;

    const start = () => {
      if (unwatch) return;
      unwatch = watchBlockNumber(client, {
        emitOnBegin: true,
        pollingInterval: 3000,
        onBlockNumber: (number) => setBlock(Number(number)),
        onError: () => undefined,
      });
    };
    const stop = () => {
      unwatch?.();
      unwatch = null;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, []);

  return block;
}
