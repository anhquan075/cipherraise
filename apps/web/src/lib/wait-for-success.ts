import { encodePacked, keccak256, type Address, type Hex, type Transaction } from "viem";

export type SentCall = Pick<Transaction, "hash" | "from" | "nonce" | "to" | "value" | "input">;
export type CallIdentity = { nonce: number; fingerprint: Hex };

export function callIdentity(tx: SentCall): CallIdentity | undefined {
  if (!tx.to || !Number.isSafeInteger(tx.nonce) || tx.nonce < 0) return;
  return {
    nonce: tx.nonce,
    fingerprint: keccak256(encodePacked(["address", "address", "uint256", "bytes"], [tx.from, tx.to, tx.value, tx.input])),
  };
}

/** The minimal client surface this helper needs, so tests can pass a plain object. */
export type ReceiptClient<R extends { status: "success" | "reverted" }> = {
  waitForTransactionReceipt: (args: {
    hash: `0x${string}`;
    replacement?: { from: Address; nonce: number };
    onReplaced?: (replacement: { reason: string; transaction?: SentCall }) => void;
  }) => Promise<R>;
};

/**
 * Thrown when a transaction was mined but the contract reverted it. A mined hash alone does not mean
 * the action happened, so every screen waits through this helper instead of reading only the hash.
 * The message contains the word "reverted" so the error classifier treats it as a contract revert.
 */
export class RevertedTransactionError extends Error {
  readonly hash: `0x${string}`;

  constructor(hash: `0x${string}`) {
    super(`The transaction was mined but reverted: ${hash}`);
    this.name = "RevertedTransactionError";
    this.hash = hash;
  }
}

/** Waits for the receipt and returns it only if the transaction succeeded; otherwise throws. */
export async function waitForSuccess<R extends { status: "success" | "reverted"; transactionHash: `0x${string}` }>(
  client: ReceiptClient<R>,
  hash: `0x${string}`,
  identity?: CallIdentity & { from: Address },
): Promise<R> {
  let expectedHash: Hex | undefined = hash;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    replacement: identity && { from: identity.from, nonce: identity.nonce },
    onReplaced: ({ reason, transaction }) => {
      // Without the dropped original's calldata viem cannot classify the replacement.
      const candidate = identity && transaction && callIdentity(transaction);
      const sameCall = identity
        ? candidate?.nonce === identity.nonce && candidate.fingerprint === identity.fingerprint
        : reason === "repriced";
      expectedHash = sameCall ? transaction?.hash : undefined;
    },
  });
  if (receipt.transactionHash !== expectedHash) {
    throw new Error("The wallet replaced this transaction with a different action. Check BscScan.");
  }
  if (receipt.status !== "success") throw new RevertedTransactionError(receipt.transactionHash);
  return receipt;
}
