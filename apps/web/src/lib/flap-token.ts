import { bytesToHex, getContractAddress, hexToBytes, keccak256, toHex, type Address, type Hex } from "viem";

function cloneBytecodeHash(tokenImpl: Address): Hex {
  return keccak256(`0x3d602d80600a3d3981f3363d3d373d3d3d363d73${tokenImpl.slice(2)}5af43d82803e903d91602b57fd5bf3`);
}

export function tokenPredictor(portal: Address, tokenImpl: Address) {
  const bytecodeHash = cloneBytecodeHash(tokenImpl);
  return (salt: Hex) => getContractAddress({ opcode: "CREATE2", from: portal, salt, bytecodeHash });
}

export interface TokenSaltMatch {
  salt: Hex;
  predictedToken: Address;
  attempts: number;
}

/**
 * Tries salts keccak256(seedBase + i) for i = 0, 1, ... until the CREATE2 token address ends in 7777.
 * Hashes raw bytes in a reused buffer and only builds the checksummed address for the match.
 */
export function searchTokenSalt(
  portal: Address,
  tokenImpl: Address,
  seedBase: bigint,
  onProgress?: (attempts: number) => void,
  progressEvery = 2000,
): TokenSaltMatch {
  // CREATE2 preimage: 0xff ++ portal (20) ++ salt (32) ++ bytecodeHash (32).
  const preimage = new Uint8Array(85);
  preimage[0] = 0xff;
  preimage.set(hexToBytes(portal), 1);
  preimage.set(hexToBytes(cloneBytecodeHash(tokenImpl)), 53);

  for (let i = 0; ; i++) {
    const salt = keccak256(toHex(seedBase + BigInt(i)), "bytes");
    preimage.set(salt, 21);
    const hash = keccak256(preimage, "bytes");
    if (hash[30] === 0x77 && hash[31] === 0x77) {
      const saltHex = bytesToHex(salt);
      return { salt: saltHex, predictedToken: tokenPredictor(portal, tokenImpl)(saltHex), attempts: i + 1 };
    }
    if (onProgress && i > 0 && i % progressEvery === 0) onProgress(i);
  }
}
