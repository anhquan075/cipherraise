import { getContractAddress, keccak256, toHex, type Address, type Hex } from "viem";

interface SaltWorkerRequest {
  portal: Address;
  tokenImpl: Address;
  seed?: string;
}

self.onmessage = (event: MessageEvent<SaltWorkerRequest>) => {
  const { portal, tokenImpl, seed } = event.data;
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = seed ? BigInt(keccak256(toHex(seed))) & ((1n << 64n) - 1n) : BigInt(Date.now()) * 1_000_000n;
  const started = performance.now();

  for (let i = 0n; ; i++) {
    const candidate = keccak256(toHex(seedBase + i));
    const predictedToken = getContractAddress({
      opcode: "CREATE2",
      from: portal,
      salt: candidate,
      bytecodeHash,
    });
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
