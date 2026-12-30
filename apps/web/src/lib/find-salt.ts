import type { Hex } from "viem";
import { PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS } from "./contracts";

/** Flap launches need a token address ending in 7777, so the browser looks for a salt that leads to one. */
export function findSalt() {
  return new Promise<Hex>((resolve, reject) => {
    const worker = new Worker(new URL("../workers/salt.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ type: string; salt?: Hex }>) => {
      if (data.type !== "found" || !data.salt) return;
      worker.terminate();
      resolve(data.salt);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("The browser could not search for a token address."));
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  });
}
