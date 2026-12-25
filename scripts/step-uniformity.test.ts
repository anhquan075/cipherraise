import assert from "node:assert/strict";
import { test } from "node:test";
import { calldataGas, compareSteps, walletStep, type StepTx } from "./step-uniformity.ts";

const tx = (over: Partial<StepTx> = {}): StepTx => ({
  step: "contribute", gasUsed: 1_000_000n + calldataGas("0xc0de000101ff00"), input: "0xc0de000101ff00", shape: "a,b", opensBlock: false, opensRaise: false, ...over,
});

test("calldata costs 4 gas for a zero byte and 16 for any other", () => {
  assert.equal(calldataGas("0x"), 0n);
  assert.equal(calldataGas("0x00ff0001"), 4n + 16n + 4n + 16n);
});

test("only the steps of a wallet are compared", () => {
  assert.equal(walletStep("wallet12.contribute"), "contribute");
  assert.equal(walletStep("close"), undefined);
  assert.equal(walletStep("creator.fundGas"), undefined);
});

test("ciphertext bytes that differ only change the calldata cost, so the wallets still match", () => {
  const other = "0xc0de0001010000";
  const [row] = compareSteps([tx(), tx({ input: other, gasUsed: 1_000_000n + calldataGas(other) })]);
  assert.equal(row.uniform, true);
  assert.equal(row.wallets, 2);
  assert.deepEqual(row.groups.map((g) => [g.gas, g.wallets]), [[1_000_000n, 2]]);
  assert.ok(row.maxGas > row.minGas);
});

test("one wallet that costs a single gas more than its equals is reported", () => {
  const [row] = compareSteps([tx(), tx(), tx({ gasUsed: tx().gasUsed + 1n })]);
  assert.equal(row.uniform, false);
});

test("a different log shape or input size is reported even when the gas matches", () => {
  assert.equal(compareSteps([tx(), tx({ shape: "a,b,c" })])[0].uniform, false);
  const longer = "0xc0de000101ff0000";
  assert.equal(compareSteps([tx(), tx({ input: longer, gasUsed: 1_000_000n + calldataGas(longer) })])[0].uniform, false);
});

test("position is a public reason to differ: first in the block, or first in the raise", () => {
  const [row] = compareSteps([
    tx({ opensRaise: true, opensBlock: true, gasUsed: tx().gasUsed + 39_752n, shape: "a,b,setup" }),
    tx({ opensBlock: true, gasUsed: tx().gasUsed + 4n }), tx({ opensBlock: true, gasUsed: tx().gasUsed + 4n }), tx(), tx(),
  ]);
  assert.equal(row.uniform, true);
  assert.deepEqual(row.groups.map((g) => g.position), ["first in the raise", "first in its block", "any other"]);
  assert.equal(row.compared, 4, "a wallet with no equal to compare with proves nothing");
});

test("a position does not excuse a difference between two wallets that share it", () => {
  const [row] = compareSteps([tx({ opensBlock: true }), tx({ opensBlock: true, gasUsed: tx().gasUsed + 4n })]);
  assert.equal(row.uniform, false);
});

test("two functions behind one step are compared apart: a claim sent by a relayer is not a wallet's own claim", () => {
  const own = "0x4e71d92d", signed = "0xaabbccdd01";
  const rows = compareSteps([own, own, signed].map((input) => tx({ step: "dividend", input, gasUsed: 500n + BigInt(input.length) * 100n + calldataGas(input) })));
  assert.deepEqual(rows.map((r) => [r.step, r.selector, r.wallets, r.compared, r.uniform]),
    [["dividend", own, 2, 2, true], ["dividend", "0xaabbccdd", 1, 0, true]]);
});
