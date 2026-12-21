import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeEventTopics, parseAbi, zeroHash, type PublicClient, type TransactionReceipt } from "viem";
import { checkRecordedRun, matchesPayout } from "../src/lib/recorded-check.ts";

const owner = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const vault = "0x3333333333333333333333333333333333333333";
const relay = "0x4444444444444444444444444444444444444444";
const abi = parseAbi([
  "event TaxClaimed(address indexed contributor, address indexed recipient)",
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
]);
const claim = {
  address: vault, data: "0x", topics: encodeEventTopics({ abi, eventName: "TaxClaimed", args: [owner, owner] }),
};
const move = {
  address: token, data: "0x", topics: encodeEventTopics({
    abi, eventName: "ConfidentialTransfer", args: [vault, owner, `0x${"ab".repeat(32)}`],
  }),
};
const tx = { status: "success", from: relay, to: vault, logs: [claim, move] };

test("a relayed dividend needs a matching claim and one encrypted transfer from the recorded vault", () => {
  const verify = (overrides: object) => matchesPayout({ ...tx, ...overrides } as TransactionReceipt,
    "TaxClaimed", vault, token, owner, owner, relay);
  assert.ok(verify({}));
  for (const override of [
    { status: "reverted" }, { from: owner }, { to: owner }, { logs: [claim] }, { logs: [move] },
    { logs: [claim, move, move] }, { logs: [{ ...claim, address: token }, move] },
    { logs: [claim, { ...move, address: vault }] },
    { logs: [claim, { ...move, topics: [...move.topics.slice(0, 3), zeroHash] }] },
    { logs: [claim, { ...move, topics: encodeEventTopics({
      abi, eventName: "ConfidentialTransfer", args: [vault, relay, `0x${"ab".repeat(32)}`],
    }) }] },
  ]) assert.equal(verify(override), false);
});

test("wrong chain, mismatched hashes and RPC errors never count as matches", async () => {
  const mock = (chain: number, read: () => Promise<unknown>) => ({
    getChainId: async () => chain, getTransactionReceipt: read,
  }) as unknown as PublicClient;
  const offline = async () => { throw new Error("offline"); };
  for (const run of [2, 4, 7] as const) {
    assert.equal(await checkRecordedRun(mock(56, offline), run), "network");
    assert.equal(await checkRecordedRun(mock(97, async () => ({ ...tx, transactionHash: zeroHash })), run), "mismatch");
    await assert.rejects(checkRecordedRun(mock(97, offline), run), /offline/);
  }
});

test("run 7 starts every receipt and field read before any of them returns", async () => {
  let calls = 0;
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const read = async () => { calls++; await gate; return { ...tx, transactionHash: zeroHash }; };
  const client = { getChainId: async () => 97, getTransactionReceipt: read, readContract: read } as unknown as PublicClient;
  const result = checkRecordedRun(client, 7);
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(calls, 13);
  release();
  assert.equal(await result, "mismatch");
});
