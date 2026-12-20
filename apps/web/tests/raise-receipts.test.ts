import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hex } from "viem";
import { getReceipts, receiptKey, saveReceipt, subscribeReceipts, waitForRaiseTx } from "../src/lib/raise-receipts.ts";
import { recordedSteps, workflow } from "../src/lib/raise-workflow.ts";
import deployments from "../src/data/bsc-testnet.json" with { type: "json" };

const launcher: Address = `0x${"a".repeat(40)}`;
const account: Address = `0x${"b".repeat(40)}`;
const hash: Hex = `0x${"1".repeat(64)}`;
const faster: Hex = `0x${"2".repeat(64)}`;
const key = receiptKey(launcher, account);

test("a submitted hash is pending until a receipt arrives; a speedup replaces rather than duplicates it", async () => {
  const changes: string[] = [];
  const unsubscribe = subscribeReceipts(() => changes.push(getReceipts(key).at(-1)!.status));
  const client: Parameters<typeof waitForRaiseTx>[0] = {
    async waitForTransactionReceipt({ onReplaced }) {
      onReplaced?.({ reason: "repriced" });
      return { status: "success", transactionHash: faster };
    },
  };
  assert.equal(await waitForRaiseTx(client, launcher, account, "close", hash), faster);
  unsubscribe();
  assert.deepEqual(changes, ["pending", "confirmed"]);
  assert.deepEqual(getReceipts(key), [{ action: "close", hash: faster, status: "confirmed" }]);
  assert.equal(receiptKey(launcher.toUpperCase(), account), key);
  assert.deepEqual(getReceipts(receiptKey(launcher, launcher)), []);
  assert.deepEqual(getReceipts(receiptKey(account, account)), []);
});

test("timeouts, cancellation and different replacement actions cannot confirm a step", async () => {
  for (const reason of ["timeout", "cancelled", "replaced"]) {
    const client: Parameters<typeof waitForRaiseTx>[0] = {
      async waitForTransactionReceipt({ onReplaced }) {
        if (reason === "timeout") throw new Error(reason);
        onReplaced?.({ reason });
        return { transactionHash: faster, status: "success" };
      },
    };
    await assert.rejects(waitForRaiseTx(client, launcher, account, "finalize", hash), /timeout|replaced/);
    assert.deepEqual(getReceipts(key).at(-1), { action: "finalize", hash, status: "unverified" });
  }
  assert.equal(getReceipts(key).filter(entry => entry.hash === hash).length, 1);
});

test("a reverted speedup links to the mined hash and not the dropped transaction", async () => {
  const client: Parameters<typeof waitForRaiseTx>[0] = {
    async waitForTransactionReceipt({ onReplaced }) {
      onReplaced?.({ reason: "repriced" });
      return { status: "reverted", transactionHash: faster };
    },
  };
  await assert.rejects(waitForRaiseTx(client, account, launcher, "refund", hash), /reverted/);
  assert.deepEqual(getReceipts(receiptKey(account, launcher)), [{ action: "refund", hash: faster, status: "reverted" }]);
});

test("the tab stores only action, status and hash and ignores malformed history", () => {
  const stored = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (key: string) => stored.get(key), setItem: (key: string, value: string) => stored.set(key, value),
  } });
  try {
    const entry = { action: "wrap", hash, status: "confirmed" } as const;
    saveReceipt("first", entry);
    assert.deepEqual(JSON.parse(stored.get("first")!), [entry]);
    stored.set("reload", JSON.stringify([entry, { ...entry, hash: "bad" }, { ...entry, action: "bad" }, { ...entry, status: "bad" }]));
    assert.deepEqual(getReceipts("reload"), [entry]);
  } finally {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

test("refund paths stop at the last completed stage and never mark launch complete", () => {
  assert.deepEqual(workflow(2, "done", false, false).path, ["Fund", "Close", "Refund"]);
  assert.deepEqual(workflow(2, "done", true, false).path, ["Fund", "Close", "Finalize", "Refund"]);
  assert.deepEqual(workflow(2, "done", true, true).path, ["Fund", "Close", "Finalize", "Unwrap", "Refund"]);
  assert.equal(workflow(3, "finalize-unwrap", true, true).current, "Unwrap");
  assert.equal(workflow(3, "launch", true, true).current, "Launch");
});

test("recorded links stay scoped to the exact launcher on each target", () => {
  const { cipherraise, openfour } = deployments;
  const { runs, txHashes } = cipherraise.evidence;
  assert.deepEqual(recordedSteps(launcher), {});
  assert.equal(recordedSteps(runs.ev4.launcher.toLowerCase()).Launch?.[0][1], txHashes.ev4_launch);
  assert.equal(recordedSteps(runs.ev2.launcher).Refund?.length, 3);
  assert.equal(recordedSteps(openfour.run.launcher).Claim?.length, 6);
  for (const run of [openfour.run, cipherraise.livePhase3E2E.run1, runs.ev1, runs.ev2, runs.ev3, runs.ev4]) {
    for (const [, tx] of Object.values(recordedSteps(run.launcher)).flat()) assert.match(tx, /^0x[a-f0-9]{64}$/i);
  }
});
