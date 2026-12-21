import { keccak256, toHex, type Address } from "viem";
import { searchTokenSalt } from "../lib/flap-token";

interface SaltWorkerRequest {
  portal: Address;
  tokenImpl: Address;
  seed?: string;
}

self.onmessage = (event: MessageEvent<SaltWorkerRequest>) => {
  const { portal, tokenImpl, seed } = event.data;
  const seedBase = seed ? BigInt(keccak256(toHex(seed))) & ((1n << 64n) - 1n) : BigInt(Date.now()) * 1_000_000n;
  const started = performance.now();

  const { salt, predictedToken, attempts } = searchTokenSalt(portal, tokenImpl, seedBase, (progressAttempts) => {
    self.postMessage({
      type: "progress",
      attempts: progressAttempts,
      elapsedMs: Math.round(performance.now() - started),
    });
  });
  self.postMessage({
    type: "found",
    salt,
    predictedToken,
    attempts,
    elapsedMs: Math.round(performance.now() - started),
  });
};
