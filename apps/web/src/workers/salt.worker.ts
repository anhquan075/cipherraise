import { keccak256, toHex, type Address } from "viem";
import { tokenPredictor } from "../lib/flap-token";

interface SaltWorkerRequest {
  portal: Address;
  tokenImpl: Address;
  seed?: string;
}

self.onmessage = (event: MessageEvent<SaltWorkerRequest>) => {
  const { portal, tokenImpl, seed } = event.data;
  const predict = tokenPredictor(portal, tokenImpl);
  const seedBase = seed ? BigInt(keccak256(toHex(seed))) & ((1n << 64n) - 1n) : BigInt(Date.now()) * 1_000_000n;
  const started = performance.now();

  for (let i = 0n; ; i++) {
    const candidate = keccak256(toHex(seedBase + i));
    const predictedToken = predict(candidate);
    if (predictedToken.toLowerCase().endsWith("7777")) {
      self.postMessage({
        type: "found",
        salt: candidate,
        predictedToken,
        attempts: Number(i + 1n),
        elapsedMs: Math.round(performance.now() - started),
      });
      return;
    }
    if (i > 0n && i % 2000n === 0n) {
      self.postMessage({
        type: "progress",
        attempts: Number(i),
        elapsedMs: Math.round(performance.now() - started),
      });
    }
  }
};
