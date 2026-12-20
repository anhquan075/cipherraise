/** The minimal client surface this helper needs, so tests can pass a plain object. */
export type ReceiptClient<R extends { status: "success" | "reverted" }> = {
  waitForTransactionReceipt: (args: {
    hash: `0x${string}`;
    onReplaced?: (replacement: { reason: string }) => void;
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
): Promise<R> {
  let replaced = false;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    onReplaced: ({ reason }) => { if (reason !== "repriced") replaced = true; },
  });
  if (replaced) throw new Error("The wallet replaced this transaction with a different action. Check BscScan.");
  if (receipt.status !== "success") throw new RevertedTransactionError(receipt.transactionHash);
  return receipt;
}
