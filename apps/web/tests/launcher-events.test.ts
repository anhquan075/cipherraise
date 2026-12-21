import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, PublicClient } from "viem";
import { scanContributedWallets } from "../src/lib/launcher-events.ts";

const LAUNCHER = "0x00000000000000000000000000000000000000aa" as Address;
const wallet = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;

/** Fake node: `contributions` maps block to wallet; ranges whose `toBlock` is at or below `failAt` reject. */
function fakeClient(head: bigint, contributions: Map<bigint, Address>, failAt?: { block: bigint; message: string }) {
  let inFlight = 0;
  const stats = { calls: 0, maxInFlight: 0 };
  const client = {
    getBlockNumber: async () => head,
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      stats.calls++;
      inFlight++;
      stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      if (failAt && toBlock <= failAt.block) throw new Error(failAt.message);
      return [...contributions]
        .filter(([block]) => block >= fromBlock && block <= toBlock)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, contributor]) => ({ args: { contributor } }));
    },
  };
  return { client: client as unknown as PublicClient, stats };
}

test("reads to genesis, oldest wallet first, each once", async () => {
  const contributions = new Map([
    [5n, wallet(1)],
    [15_000n, wallet(2)],
    [35_000n, wallet(1)],
    [45_000n, wallet(3)],
  ]);
  const { client, stats } = fakeClient(45_123n, contributions);
  const scan = await scanContributedWallets(client, LAUNCHER);
  assert.deepEqual(scan, { wallets: [wallet(1), wallet(2), wallet(3)], scannedFrom: 0n, stoppedBy: "limit" });
  assert.equal(stats.calls, 5);
});

test("stops at the chunk limit and reports where the window began", async () => {
  const { client, stats } = fakeClient(1_000_000n, new Map([[995_000n, wallet(7)], [900_000n, wallet(8)]]));
  const scan = await scanContributedWallets(client, LAUNCHER, 6);
  assert.deepEqual(scan, { wallets: [wallet(7)], scannedFrom: 940_001n, stoppedBy: "limit" });
  assert.equal(stats.calls, 6);
});

test("requests windows a few at a time instead of one after another", async () => {
  const { client, stats } = fakeClient(1_000_000n, new Map());
  await scanContributedWallets(client, LAUNCHER);
  assert.equal(stats.calls, 24);
  assert.ok(stats.maxInFlight > 1 && stats.maxInFlight <= 6, `max in flight ${stats.maxInFlight}`);
});

test("a pruned window keeps newer results and stops issuing requests", async () => {
  const contributions = new Map([[999_000n, wallet(1)], [975_000n, wallet(2)], [955_000n, wallet(3)]]);
  const { client, stats } = fakeClient(1_000_000n, contributions, { block: 960_000n, message: "History has been pruned" });
  const scan = await scanContributedWallets(client, LAUNCHER);
  assert.deepEqual(scan, { wallets: [wallet(2), wallet(1)], scannedFrom: 960_001n, stoppedBy: "pruned" });
  assert.ok(stats.calls <= 8, `calls ${stats.calls}`);
});

test("any other failure is reported as an error", async () => {
  const { client } = fakeClient(1_000_000n, new Map([[999_000n, wallet(1)]]), { block: 990_000n, message: "rate limited" });
  const scan = await scanContributedWallets(client, LAUNCHER);
  assert.deepEqual(scan, { wallets: [wallet(1)], scannedFrom: 990_001n, stoppedBy: "error" });
});
