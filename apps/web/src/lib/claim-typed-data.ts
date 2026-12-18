import type { Address } from "viem";

/**
 * EIP-712 data for a relayed claim. The contributor signs who may submit the claim (`relayer`), so a signature
 * copied from the network cannot be used by anyone else, and no fee field exists: the contracts pay a relayer
 * nothing. Names and versions here must match `domainSeparator()` in the launcher and the vault; a test hashes
 * fixed inputs here and in Solidity and requires the same digest.
 */
const DOMAINS = {
  launcher: { name: "CipherRaiseLauncher", version: "3" },
  vault: { name: "CipherRaiseTaxVault", version: "2" },
} as const;

const CLAIM_TO_TYPES = {
  ClaimTo: [
    { name: "contributor", type: "address" },
    { name: "recipient", type: "address" },
    { name: "relayer", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export interface ClaimTypedDataInput {
  kind: keyof typeof DOMAINS;
  chainId: number;
  verifyingContract: Address;
  contributor: Address;
  recipient: Address;
  relayer: Address;
  nonce: bigint;
  deadline: bigint;
}

export function claimTypedData(input: ClaimTypedDataInput) {
  return {
    domain: {
      ...DOMAINS[input.kind],
      chainId: input.chainId,
      verifyingContract: input.verifyingContract,
    },
    types: CLAIM_TO_TYPES,
    primaryType: "ClaimTo" as const,
    message: {
      contributor: input.contributor,
      recipient: input.recipient,
      relayer: input.relayer,
      nonce: input.nonce,
      deadline: input.deadline,
    },
  };
}
