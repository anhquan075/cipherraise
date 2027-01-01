import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, zeroAddress } from "viem";
import { LAUNCHER_FACTORY_ADDRESS, PORTAL_ADDRESS } from "../src/lib/contracts.ts";
import { FLAP_RAISE_CONFIG } from "../src/lib/create-request.ts";
import { createFlapHost, flapError, readFlapSnapshot } from "../src/lib/flap-host.ts";
import { LAUNCHER_CREATED_EVENT } from "../src/lib/launcher-events.ts";

const WALLET = `0x${"1".repeat(40)}` as const;
const RAISE = `0x${"3".repeat(40)}` as const;
const HASH = `0x${"a".repeat(64)}` as const;
const SALT = `0x${"5".repeat(64)}` as const;

/** A chain that answers from a table, records what is sent to it, and mines at once unless told otherwise. */
function chain(answers: Record<string, unknown> = {}, receipt: unknown = { status: "success", transactionHash: HASH, logs: [] }) {
  const sent: { to: string; value?: bigint; functionName: string; args?: readonly unknown[] }[] = [];
  const tried: string[] = [];
  const mined = async () => { if (receipt instanceof Error) throw receipt; return receipt; };
  const client = {
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      const answer = functionName === "getLauncher" ? answers.getLauncher ?? { launcherFactory: LAUNCHER_FACTORY_ADDRESS } : answers[functionName];
      if (answer === undefined) throw new Error(`${functionName} reverted`);
      return typeof answer === "function" ? answer(...(args ?? [])) : answer;
    },
    simulateContract: async (request: { functionName: string }) => {
      tried.push(request.functionName);
      if (answers.refuses === request.functionName) throw Object.assign(new Error("execution reverted"), { shortMessage: "The contract function reverted." });
      return { request };
    },
    waitForTransactionReceipt: mined,
    getTransactionReceipt: mined,
  };
  const wallet = {
    writeContract: async ({ address, functionName, args, value }: { address: string; functionName: string; args?: readonly unknown[]; value?: bigint }) => {
      if (answers.cancels) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      sent.push({ to: address, functionName, args, value });
      return HASH;
    },
  };
  const parts = { client, wallet, account: WALLET, launcher: RAISE, findSalt: async () => SALT } as never;
  return { client: client as never, sent, tried, host: createFlapHost(parts) };
}

const raise = {
  state: 4, saleDeadline: 1_800_000_000n, closedAt: 1_800_000_100n, finalizedAt: 0n, minRaise: 2000_000000n, hardCap: 3000_000000n,
  walletCap: 1500_000000n, minContributors: 3, revealedTotal: 2500_000000n, cQuote: "0xF68A432D75aC4E7c457D3E502AeC6F288843f2cF",
  launchedToken: zeroAddress, hasContributed: (who: string) => who === WALLET, claimed: () => false, refunded: () => false,
};

test("the snapshot has the shapes Flap's page uses: text for numbers, lowercase addresses, null for an empty one", async () => {
  const snapshot = await readFlapSnapshot(chain(raise).client, RAISE, WALLET);
  assert.equal(snapshot!.state, "4");
  assert.equal(snapshot!.minRaise, "2000000000");
  assert.equal(snapshot!.quote, "0xf68a432d75ac4e7c457d3e502aec6f288843f2cf");
  assert.equal(snapshot!.token, null);
  assert.equal(snapshot!.joined, true);
  assert.equal(snapshot!.claimed, false);
});

test("without a wallet, or when a read fails, the value is null and the rest still shows", async () => {
  const { walletCap: _, ...older } = raise;
  const snapshot = await readFlapSnapshot(chain(older).client, RAISE, undefined);
  assert.equal(snapshot!.joined, null);
  assert.equal(snapshot!.claimed, null);
  assert.equal(snapshot!.walletCap, null);
  assert.equal(snapshot!.state, "4");
});

test("a contract that our factory did not make is not read at all", async () => {
  assert.equal(await readFlapSnapshot(chain({ ...raise, getLauncher: { launcherFactory: WALLET } }).client, RAISE, WALLET), null);
  assert.equal(await readFlapSnapshot(chain({ ...raise, getLauncher: () => { throw new Error("execution reverted"); } }).client, RAISE, WALLET), null);
});

test("creating sends the form's settings to Flap's Portal for our factory, with the fee, and returns the new raise", async () => {
  const config = {
    name: "Test", symbol: "TST", meta: "", salt: SALT, minRaise: 2000_000000n, hardCap: 3000_000000n, walletCap: 1500_000000n, saleDuration: 3600,
    quoteAdapter: WALLET, vaultFactory: WALLET, auditor: zeroAddress, creatorBps: 0, vestingDuration: 0, minContributors: 3,
  };
  const topics = encodeEventTopics({ abi: [LAUNCHER_CREATED_EVENT], args: { factory: LAUNCHER_FACTORY_ADDRESS, launcher: RAISE, creator: WALLET } });
  const created = { address: LAUNCHER_FACTORY_ADDRESS, topics, data: SALT };
  const forged = { ...created, address: WALLET, topics: encodeEventTopics({ abi: [LAUNCHER_CREATED_EVENT], args: { factory: WALLET, launcher: WALLET, creator: WALLET } }) };
  const { host, sent, tried } = chain({ SALT_LOCK_FEE: 5n }, { status: "success", transactionHash: HASH, logs: [forged, created] });
  const configuration = host.encode(FLAP_RAISE_CONFIG as never, [config]);
  assert.equal(configuration, encodeAbiParameters(FLAP_RAISE_CONFIG, [config]));
  assert.equal(await host.quote(), "5");
  assert.equal(await host.findSalt(), SALT);
  const receipt = await host.submit({ kind: "create", configuration, valueWei: "5" });
  assert.deepEqual(receipt, { status: "success", hash: HASH, launcherAddress: RAISE });
  assert.deepEqual(sent, [{ to: PORTAL_ADDRESS, functionName: "newLauncher", args: [LAUNCHER_FACTORY_ADDRESS, configuration], value: 5n }]);
  assert.deepEqual(tried, ["newLauncher"]);
});

test("a button sends its own function to the raise and nothing else", async () => {
  const { host, sent } = chain();
  assert.deepEqual(await host.submit({ kind: "action", action: "claim" }), { status: "success", hash: HASH });
  assert.deepEqual(sent, [{ to: RAISE, functionName: "claim", args: undefined, value: undefined }]);
});

test("a function the package does not declare is refused before the wallet opens", async () => {
  const { host, sent, tried } = chain();
  await assert.rejects(host.submit({ kind: "action", action: "pause" as never }), { message: "invalidTransaction" });
  await assert.rejects(host.submit({ kind: "action", action: "toString" as never }), { message: "invalidTransaction" });
  assert.deepEqual([sent, tried], [[], []]);
});

test("a call the contract would turn down never reaches the wallet", async () => {
  const { host, sent } = chain({ refuses: "claim" });
  await assert.rejects(host.submit({ kind: "action", action: "claim" }), { message: "simulationFailed" });
  assert.deepEqual(sent, []);
});

test("a cancelled request says so", async () => {
  await assert.rejects(chain({ cancels: true }).host.submit({ kind: "action", action: "claim" }), { message: "walletRejected" });
});

test("a slow network is pending, a refused call is reverted, and a swapped transaction is not called a success", async () => {
  const claim = { kind: "action", action: "claim" } as const;
  const slow = chain({}, Object.assign(new Error("Timed out"), { name: "WaitForTransactionReceiptTimeoutError" }));
  assert.deepEqual(await slow.host.submit(claim), { status: "pending", hash: HASH });
  assert.deepEqual(await chain({}, { status: "reverted", transactionHash: HASH, logs: [] }).host.submit(claim), { status: "reverted", hash: HASH });
  assert.deepEqual(await chain({}, { status: "success", transactionHash: SALT, logs: [] }).host.submit(claim), { status: "unverified", hash: HASH });
});

test("checking a transaction again reads its receipt, and a missing one is still pending", async () => {
  assert.deepEqual(await chain().host.checkReceipt(HASH), { status: "success", hash: HASH });
  const missing = Object.assign(new Error("not found"), { name: "TransactionReceiptNotFoundError" });
  assert.deepEqual(await chain({}, missing).host.checkReceipt(HASH), { status: "pending", hash: HASH });
  await assert.rejects(chain({}, new Error("HTTP request failed.")).host.checkReceipt(HASH), { message: "receiptUnavailable" });
});

test("errors get the names Flap's page uses", () => {
  const named = (err: unknown) => flapError(err).message;
  assert.equal(named(Object.assign(new Error("x"), { code: 4001 })), "walletRejected");
  assert.equal(named(Object.assign(new Error("x"), { code: -32002 })), "walletBusy");
  assert.equal(named(new Error("execution reverted")), "simulationFailed");
  assert.equal(named(new Error("saltUnavailable")), "saltUnavailable");
  // The page has its own sentence for anything it does not know: nothing was sent, try again.
  assert.equal(named(new Error("HTTP request failed.")), "networkUnavailable");
});
