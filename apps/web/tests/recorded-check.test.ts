import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, parseAbi, parseAbiParameters, zeroHash, type PublicClient, type TransactionReceipt } from "viem";
import { checkRecordedRun, matchesBudget, matchesCrowd, matchesPayout, matchesForkSettings, matchesSealedFailure, matchesTrade, budgets, runFourPool } from "../src/lib/recorded-check.ts";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import eight from "../src/data/openfour-run-8.json" with { type: "json" };
import thirteen from "../src/data/openfour-run-13.json" with { type: "json" };
import template from "../src/data/openfour-template.json" with { type: "json" };
import twentyTwo from "../src/data/openfour-run-22.json" with { type: "json" };

test("Run 8 uses the v1.3 factory and reconciles the exact budget separately from Run 7", () => {
  assert.equal(eight.factory, deployment.openfour.previousFactories.openfour_v1_3_0.launcherFactory);
  assert.equal(eight.version, "openfour-v1.3.0");
  assert.equal(new Set(Object.values(eight.txHashes)).size, 14);
  assert.equal(matchesBudget(1614n, 1596245999999996n, 17754000000004n, 17n, budgets[8]), true);
  assert.equal(matchesBudget(1614n, 1596245999999996n, 17754000000004n, 17n), false);
});

test("Run 8 is checked against its own version, not the version of new raises", () => {
  assert.notEqual(deployment.openfour.version, eight.version);
  assert.equal(matchesForkSettings(eight, eight.core, template.paramsHash, "openfour-v1.3.0"), true);
  assert.equal(matchesForkSettings(eight, eight.core, template.paramsHash, deployment.openfour.version), false);
  assert.equal(matchesForkSettings(eight, eight.core, zeroHash, "openfour-v1.3.0"), false);
  assert.equal(matchesForkSettings(eight, eight.launcher, template.paramsHash, "openfour-v1.3.0"), false);
});

test("Run 13 is checked against its own version, sealed preset and budget", () => {
  assert.equal(thirteen.version, deployment.openfour.previousFactories.openfour_v1_4_0.version);
  assert.notEqual(thirteen.paramsHash, template.paramsHash);
  assert.equal(matchesForkSettings(thirteen, thirteen.core, thirteen.paramsHash, "openfour-v1.4.0"), true);
  assert.equal(matchesForkSettings(thirteen, thirteen.core, template.paramsHash, "openfour-v1.4.0"), false);
  assert.equal(matchesForkSettings(thirteen, thirteen.core, thirteen.paramsHash, "openfour-v1.3.0"), false);
  assert.equal(matchesBudget(2764n, 2733595999999998n, 30404000000002n, 30n, budgets[13]), true);
  assert.equal(matchesBudget(2764n, 2733595999999998n, 30404000000002n, 30n), false);
});

test("Run 22 is checked against the current version and its own budget", () => {
  assert.equal(twentyTwo.version, deployment.openfour.version);
  assert.equal(twentyTwo.factory, deployment.openfour.launcherFactory);
  assert.equal(matchesForkSettings(twentyTwo, twentyTwo.core, twentyTwo.paramsHash, "openfour-v1.5.0"), true);
  assert.equal(matchesForkSettings(twentyTwo, twentyTwo.core, thirteen.paramsHash, "openfour-v1.5.0"), false);
  const { total, leftoverWei } = budgets[22];
  assert.equal(matchesBudget(total, total * 10n ** 12n - leftoverWei, leftoverWei, leftoverWei / 10n ** 12n, budgets[22]), true);
});

test("a failed raise counts as sealed only if its own launcher published a zero and moved to refunds", () => {
  const event = parseAbi(["event RaiseFinalized(uint64 plainTotal, uint8 indexed nextState)"]);
  const log = (total: bigint, state: number, address = thirteen.launcher) => ({
    address, topics: encodeEventTopics({ abi: event, eventName: "RaiseFinalized", args: { nextState: state } }),
    data: encodeAbiParameters(parseAbiParameters("uint64"), [total]),
  });
  const receipt = (logs: object[]) => ({ status: "success", logs }) as unknown as TransactionReceipt;
  assert.equal(matchesSealedFailure(receipt([log(0n, 2)]), thirteen.launcher), true);
  for (const logs of [[], [log(1n, 2)], [log(0n, 3)], [log(0n, 2, thirteen.core)]]) {
    assert.equal(matchesSealedFailure(receipt(logs), thirteen.launcher), false);
  }
});

test("Run 13 needs a crowd receipt that says the minimum was met", () => {
  const event = parseAbi(["event CrowdConfirmed(uint64 plainCount, bool passed)"]);
  const log = (met: boolean, address = thirteen.launcher) => ({
    address, topics: encodeEventTopics({ abi: event, eventName: "CrowdConfirmed" }),
    data: encodeAbiParameters(parseAbiParameters("uint64,bool"), [3n, met]),
  });
  const receipt = (logs: object[]) => ({ status: "success", logs }) as unknown as TransactionReceipt;
  assert.equal(matchesCrowd(receipt([log(true)]), thirteen.launcher), true);
  for (const logs of [[], [log(false)], [log(true, thirteen.core)]]) assert.equal(matchesCrowd(receipt(logs), thirteen.launcher), false);
});

const owner = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const vault = "0x3333333333333333333333333333333333333333";
const relay = "0x4444444444444444444444444444444444444444";
const abi = parseAbi([
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
  "event TaxClaimed(address indexed contributor, address indexed recipient)",
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
]);

test("the recorded buy needs the right pool, trader, router and direction", () => {
  const router = deployment.flap.v2Router as `0x${string}`;
  const trader = deployment.cipherraise.evidence.runs.ev4.wallets[2] as `0x${string}`;
  const log = {
    address: runFourPool,
    data: encodeAbiParameters(parseAbiParameters("uint256,uint256,uint256,uint256"), [10n, 0n, 0n, 7n]),
    topics: encodeEventTopics({ abi, eventName: "Swap", args: { sender: router, to: trader } }),
  };
  const buy = { status: "success", from: trader, to: router, logs: [log] } as TransactionReceipt;
  assert.ok(matchesTrade(buy, "buy"));
  assert.equal(matchesTrade(buy, "sell"), false);
  for (const change of [
    { from: relay }, { to: token }, { status: "reverted" }, { logs: [{ ...log, address: token }] },
    { logs: [{ ...log, topics: encodeEventTopics({ abi, eventName: "Swap", args: { sender: router, to: relay } }) }] },
  ]) assert.equal(matchesTrade({ ...buy, ...change } as TransactionReceipt, "buy"), false);
});

test("the recorded purchase reconciles wei before flooring to confidential units", () => {
  const spent = 1_854_374_999_999_998n;
  const leftover = 20_625_000_000_002n;
  assert.ok(matchesBudget(1875n, spent, leftover, 20n));
  assert.equal(matchesBudget(1875n, spent + 1n, leftover, 20n), false);
  assert.equal(matchesBudget(1875n, spent + 1n, leftover - 1n, 20n), false);
  assert.equal(matchesBudget(1875n, spent, leftover, 21n), false);
  assert.equal(matchesBudget(1874n, spent, leftover, 20n), false);
});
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
  for (const run of [4, 7, 10, 13, 17, 22, 23] as const) {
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
  assert.equal(calls, 14);
  release();
  assert.equal(await result, "mismatch");
});
