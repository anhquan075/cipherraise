import assert from "node:assert/strict";
import { test } from "node:test";
import { RevertedTransactionError, waitForSuccess } from "../src/lib/wait-for-success.ts";

type FakeReceipt = { status: "success" | "reverted"; transactionHash: `0x${string}`; logs: never[] };

const HASH = "0x1111111111111111111111111111111111111111111111111111111111111111" as const;

/** A client that returns the given receipt, recording the hash it was asked about. */
function clientReturning(receipt: FakeReceipt) {
  const calls: string[] = [];
  return {
    calls,
    client: {
      waitForTransactionReceipt: async ({ hash }: { hash: `0x${string}` }) => {
        calls.push(hash);
        return receipt;
      },
    },
  };
}

test("a successful receipt is handed back unchanged so callers can read its logs", async () => {
  const receipt: FakeReceipt = { status: "success", transactionHash: HASH, logs: [] };
  const { client, calls } = clientReturning(receipt);
  const result = await waitForSuccess(client, HASH);
  assert.equal(result, receipt);
  assert.deepEqual(calls, [HASH]);
});

test("a reverted receipt throws, carrying the transaction hash", async () => {
  const { client } = clientReturning({ status: "reverted", transactionHash: HASH, logs: [] });
  await assert.rejects(
    () => waitForSuccess(client, HASH),
    (err: unknown) => err instanceof RevertedTransactionError && err.hash === HASH,
  );
});

test("the revert message names the transaction and reads as a revert to the error classifier", async () => {
  const { client } = clientReturning({ status: "reverted", transactionHash: HASH, logs: [] });
  const err = await waitForSuccess(client, HASH).catch((e: unknown) => e);
  assert.ok(err instanceof Error);
  assert.match(err.message, /reverted/i);
  assert.ok(err.message.includes(HASH));
});

test("an error from the client itself passes through untouched", async () => {
  const boom = new Error("rpc down");
  const client = {
    waitForTransactionReceipt: async () => {
      throw boom;
    },
  };
  await assert.rejects(() => waitForSuccess(client, HASH), boom);
});
