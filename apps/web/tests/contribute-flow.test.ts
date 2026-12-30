import assert from "node:assert/strict";
import { test } from "node:test";
import { zeroHash, type Address, type Hex } from "viem";
import { contribute, type FlowContext, type FlowPart, type FlowRaise } from "../src/lib/contribute-flow.ts";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const me = addr(9);
const USD = 1_000_000n;
const raise: FlowRaise = { address: addr(1), cQuote: addr(2), underlyingToken: addr(3), walletCap: 2_000n * USD, saleDeadline: 1_000n, priced: true, quoteSymbol: "USD" };
const HELD = `0x${"7".repeat(64)}` as Hex;

/** A wallet and a chain that remember. `held` is the wrapped balance the wallet can read for itself. */
function world({ quote = 0n, allowance = 0n, held = 0n, sent = false, limited = false, now = 1n, state = 0 } = {}) {
  const writes: { functionName: string; args?: readonly unknown[]; value?: bigint }[] = [];
  let refuse = "";
  const reads: Record<string, () => unknown> = {
    state: () => state, balanceOf: () => quote, allowance: () => allowance, hasContributed: () => sent,
    maxLevel: () => (limited ? HELD : zeroHash), confidentialBalanceOf: () => (held ? HELD : zeroHash),
  };
  const parts: string[] = [];
  const ctx = {
    account: me, onStatus: () => {},
    client: {
      readContract: async ({ functionName }: { functionName: string }) => reads[functionName]!(),
      getBlock: async () => ({ timestamp: now }),
      waitForTransactionReceipt: async ({ hash }: { hash: Hex }) => ({ status: "success", transactionHash: hash }),
    },
    wallet: {
      writeContract: async (call: { functionName: string; args: readonly unknown[]; value?: bigint }) => {
        if (call.functionName === refuse) throw new Error("User rejected the request");
        writes.push(call);
        if (call.functionName === "mint") quote += call.args[1] as bigint;
        if (call.functionName === "deposit") quote += call.value!;
        if (call.functionName === "approve") allowance = call.args[1] as bigint;
        if (call.functionName === "wrap") held += (call.args[1] as bigint) / 1_000_000_000_000n;
        if (call.functionName === "setMaxPrice") limited = true;
        return `0x${writes.length.toString(16).padStart(64, "0")}`;
      },
    },
    zama: {
      encryptPriceLevel: async ({ level }: { level: number }) => ({ encryptedValue: `level ${level}`, inputProof: "0x" }),
      encryptUint64Value: async ({ valueUnits6 }: { valueUnits6: bigint }) => ({ encryptedValue: `amount ${valueUnits6}`, inputProof: "0x" }),
      decryptUserHandle: async () => held,
    },
  } as unknown as FlowContext;
  const run = (over: Partial<Parameters<typeof contribute>[2]> = {}, on = raise) => contribute(ctx, on, {
    amount: 1_200n * USD, wrap: 2_000n * USD, level: 5, funding: "mint", onPart: (part: FlowPart, done) => done && parts.push(part), ...over,
  });
  return { run, parts, names: () => writes.map((w) => w.functionName), writes, refuse: (name: string) => { refuse = name; } };
}

test("one press takes a new wallet from nothing to an encrypted contribution", async () => {
  const w = world();
  await w.run();
  assert.deepEqual(w.names(), ["mint", "approve", "wrap", "setMaxPrice", "confidentialTransferAndCall"]);
  assert.deepEqual(w.parts, ["funds", "limit", "amount"]);
  assert.equal(w.writes[2]!.args![1], 2_000n * 10n ** 18n, "the wrap is the suggested amount, not the contribution");
  assert.equal(w.writes[4]!.args![1], `amount ${1_200n * USD}`);
});

test("pressing again after a refusal skips what is already done", async () => {
  const w = world();
  w.refuse("wrap");
  await assert.rejects(w.run(), /rejected/);
  assert.deepEqual(w.names(), ["mint", "approve"]);
  w.refuse("confidentialTransferAndCall");
  await assert.rejects(w.run(), /rejected/);
  w.refuse("");
  await w.run({ level: null });
  assert.deepEqual(w.names(), ["mint", "approve", "wrap", "setMaxPrice", "confidentialTransferAndCall"]);
});

test("a wallet that holds enough wrapped money sends only the encrypted values", async () => {
  const w = world({ held: 2_000n * USD });
  await w.run();
  assert.deepEqual(w.names(), ["setMaxPrice", "confidentialTransferAndCall"]);
});

test("a raise without price limits never asks for one", async () => {
  const w = world();
  await w.run({ level: null }, { ...raise, priced: false });
  assert.deepEqual(w.names(), ["mint", "approve", "wrap", "confidentialTransferAndCall"]);
});

test("BNB is deposited only for what is missing", async () => {
  const w = world({ quote: 5n * 10n ** 17n });
  await w.run({ amount: USD, wrap: 2n * USD, funding: "deposit" });
  assert.equal(w.writes[0]!.functionName, "deposit");
  assert.equal(w.writes[0]!.value, 15n * 10n ** 17n);
});

test("nothing is sent when it could only fail or waste the one try", async () => {
  for (const [w, over, reason] of [
    [world({ sent: true }), {}, /already contributed/],
    [world(), { level: null }, /highest price/],
    [world(), { amount: 2_001n * USD, wrap: 3_000n * USD }, /Over the wallet limit of 2,000 USD/],
    [world({ held: 100n * USD }), { wrap: 1_000n * USD }, /Wrap at least 1,100 USD/],
    [world({ now: 1_000n }), {}, /closed/],
    [world({ state: 1 }), {}, /closed/],
  ] as const) {
    await assert.rejects(w.run(over), reason);
    assert.deepEqual(w.names(), []);
  }
});
