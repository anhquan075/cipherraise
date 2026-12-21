import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, PublicClient } from "viem";
import { CUSD_ADDRESS, QUOTE_USD_ADDRESS, WBNB_ADDRESS } from "../src/lib/contracts.ts";
import { checkCToken, type ProvenanceSource } from "../src/lib/ctoken-provenance.ts";
import { scanFactoryLaunchers } from "../src/lib/launcher-events.ts";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const FACTORY = addr(0xf0);
const LAUNCHER = addr(0xa1);
const UNLAUNCHED = addr(0xa2);
const SHARE = addr(0x51);
const LAUNCHED_TOKEN = addr(0x77);
const FAKE = addr(0xbad);

interface FakeOptions {
  head?: bigint;
  launchers?: Map<bigint, Address>;
  failLogs?: boolean;
  contracts?: Record<string, Record<string, unknown>>;
}

function fakeClient({ head = 25_000n, launchers = new Map([[12_000n, LAUNCHER], [20_000n, UNLAUNCHED]]), failLogs, contracts }: FakeOptions = {}) {
  const stats = { getLogs: 0 };
  const state: Record<string, Record<string, unknown>> = contracts ?? {
    [LAUNCHER]: { shareToken: SHARE, launchedToken: LAUNCHED_TOKEN },
    [UNLAUNCHED]: { shareToken: "0x0000000000000000000000000000000000000000", launchedToken: "0x0000000000000000000000000000000000000000" },
    [SHARE]: { underlying: LAUNCHED_TOKEN, name: "Confidential MOON", symbol: "cMOON" },
    [LAUNCHED_TOKEN]: { symbol: "MOON" },
    [CUSD_ADDRESS]: { underlying: QUOTE_USD_ADDRESS, name: "Confidential USD", symbol: "cUSD" },
    [QUOTE_USD_ADDRESS]: { symbol: "USD" },
    [FAKE]: { underlying: WBNB_ADDRESS, name: "Confidential MOON", symbol: "cMOON", shareToken: SHARE, launchedToken: WBNB_ADDRESS },
    [WBNB_ADDRESS]: { symbol: "WBNB" },
  };
  const client = {
    getBlockNumber: async () => head,
    getLogs: async ({ address, fromBlock, toBlock }: { address: Address; fromBlock: bigint; toBlock: bigint }) => {
      stats.getLogs++;
      if (failLogs) throw new Error("history pruned");
      return [...launchers]
        .filter(([block]) => block >= fromBlock && block <= toBlock)
        .map(([, launcher]) => ({ address, args: { launcher } }));
    },
    readContract: async ({ address, functionName }: { address: Address; functionName: string }) => {
      const value = state[address]?.[functionName];
      if (value === undefined) throw new Error(`reverted: ${address}.${functionName}`);
      return value;
    },
  };
  return { client: client as unknown as PublicClient, stats, state };
}

const source = (quoteTokens = [{ token: CUSD_ADDRESS, underlying: QUOTE_USD_ADDRESS }]): ProvenanceSource => ({
  factory: FACTORY,
  fromBlock: 10_000n,
  quoteTokens,
});

test("scans the factory from its deployment block to the head in bounded windows", async () => {
  const { client, stats } = fakeClient({ head: 45_000n });
  assert.deepEqual(await scanFactoryLaunchers(client, FACTORY, 10_000n), { launchers: [LAUNCHER, UNLAUNCHED], scannedTo: 45_000n });
  assert.equal(stats.getLogs, 4);
});

test("accepts a deployment quote token whose underlying matches the deployment file", async () => {
  const { client, stats } = fakeClient();
  const check = await checkCToken(client, CUSD_ADDRESS, source());
  assert.deepEqual(check, {
    status: "trusted",
    token: { token: CUSD_ADDRESS, name: "Confidential USD", symbol: "cUSD", underlying: QUOTE_USD_ADDRESS, underlyingSymbol: "USD", source: { kind: "quote" } },
  });
  assert.equal(stats.getLogs, 0);
});

test("refuses a deployment quote token whose underlying changed", async () => {
  const { client, state } = fakeClient();
  state[CUSD_ADDRESS].underlying = WBNB_ADDRESS;
  const check = await checkCToken(client, CUSD_ADDRESS, source());
  assert.equal(check.status, "untrusted");
});

test("accepts the share token of a launcher the factory created", async () => {
  const { client } = fakeClient();
  const check = await checkCToken(client, SHARE, source());
  assert.equal(check.status, "trusted");
  assert.deepEqual(check.status === "trusted" && check.token, {
    token: SHARE, name: "Confidential MOON", symbol: "cMOON", underlying: LAUNCHED_TOKEN, underlyingSymbol: "MOON",
    source: { kind: "share", launcher: LAUNCHER },
  });
});

test("refuses a lookalike contract that claims WBNB as its underlying", async () => {
  const { client } = fakeClient();
  const check = await checkCToken(client, FAKE, source());
  assert.equal(check.status, "untrusted");
  assert.match(check.status === "untrusted" ? check.reason : "", /not a CipherRaise quote token/);
});

test("refuses a factory share token whose underlying is not the launched token", async () => {
  const { client, state } = fakeClient();
  state[SHARE].underlying = WBNB_ADDRESS;
  const check = await checkCToken(client, SHARE, source());
  assert.equal(check.status, "untrusted");
});

test("refuses when the factory scan fails, and retries the scan next time", async () => {
  const failing = fakeClient({ failLogs: true });
  const check = await checkCToken(failing.client, SHARE, source());
  assert.equal(check.status, "untrusted");
  assert.match(check.status === "untrusted" ? check.reason : "", /Could not read the CipherRaise factory/);
  await checkCToken(failing.client, SHARE, source());
  assert.ok(failing.stats.getLogs >= 2);
});

test("reuses a successful factory scan for known share tokens", async () => {
  const { client, stats } = fakeClient();
  await checkCToken(client, SHARE, source());
  const calls = stats.getLogs;
  assert.equal((await checkCToken(client, SHARE, source())).status, "trusted");
  assert.equal(stats.getLogs, calls);
});

test("finds a raise that launched after the first scan, without rescanning old blocks", async () => {
  const LATER_SHARE = addr(0x52);
  const { client, stats, state } = fakeClient();
  assert.equal((await checkCToken(client, LATER_SHARE, source())).status, "untrusted");
  const calls = stats.getLogs;
  state[UNLAUNCHED] = { shareToken: LATER_SHARE, launchedToken: LAUNCHED_TOKEN };
  state[LATER_SHARE] = { underlying: LAUNCHED_TOKEN, name: "Confidential SUN", symbol: "cSUN" };
  const check = await checkCToken(client, LATER_SHARE, source());
  assert.equal(check.status, "trusted");
  assert.deepEqual(check.status === "trusted" && check.token.source, { kind: "share", launcher: UNLAUNCHED });
  assert.equal(stats.getLogs, calls);
});
