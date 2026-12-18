import { pathToFileURL } from "node:url";
import { getContractAddress, keccak256, toHex, type Address, type Hex } from "viem";

export const DEFAULT_FLAP_PORTAL: Address = "0x000042108465206185A077Edc3F3fd2b49060000";
export const DEFAULT_FLAP_TOKEN_IMPL: Address = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";

export interface MinedSaltResult {
  portal: Address;
  tokenImpl: Address;
  salt: Hex;
  predictedToken: Address;
  attempts: number;
  elapsedMs: number;
}

/**
 * Predicts EIP-1167 minimal proxy addresses created by Flap's Portal and searches for
 * a CREATE2 `salt` yielding a token address ending in `0x7777` (required for Direct Tax tokens).
 */
export function mineTaxTokenSalt(options?: {
  portal?: Address;
  tokenImpl?: Address;
  seed?: bigint;
  suffix?: string;
}): MinedSaltResult {
  const portal = options?.portal ?? DEFAULT_FLAP_PORTAL;
  const tokenImpl = options?.tokenImpl ?? DEFAULT_FLAP_TOKEN_IMPL;
  const suffix = (options?.suffix ?? "7777").toLowerCase();
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = options?.seed ?? BigInt(Date.now()) * 1_000_000n;

  const t0 = performance.now();
  for (let i = 0n; ; i++) {
    const salt = keccak256(toHex(seedBase + i));
    const predictedToken = getContractAddress({
      opcode: "CREATE2",
      from: portal,
      salt,
      bytecodeHash,
    });
    if (predictedToken.toLowerCase().endsWith(suffix)) {
      return {
        portal,
        tokenImpl,
        salt,
        predictedToken,
        attempts: Number(i + 1n),
        elapsedMs: Math.round(performance.now() - t0),
      };
    }
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const res = mineTaxTokenSalt();
  console.log(JSON.stringify(res, null, 2));
}
