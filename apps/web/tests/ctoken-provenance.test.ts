import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, PublicClient } from "viem";
import { CUSD_ADDRESS, DEPLOYMENTS, PORTAL_ADDRESS, QUOTE_USD_ADDRESS, WBNB_ADDRESS } from "../src/lib/contracts.ts";
import { DEPLOYED_PROVENANCE, checkCToken, type ProvenanceSource } from "../src/lib/ctoken-provenance.ts";
import { LAUNCHER_CREATED_EVENT, OPENFOUR_LAUNCHER_CREATED_EVENT, scanFactoryLaunchers } from "../src/lib/launcher-events.ts";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const FACTORY = addr(0xf0);
const LAUNCHER = addr(0xa1);
const UNLAUNCHED = addr(0xa2);
const SHARE = addr(0x51);
const LAUNCHED_TOKEN = addr(0x77);
const FAKE = addr(0xbad);
const OF_FACTORY = addr(0xf1);
const OF_LAUNCHER = addr(0xb1);
const OF_SHARE = addr(0x61);

interface FakeOptions {
  flapFactory?: Address;
  ofFactory?: Address;
  head?: bigint;
  launchers?: Map<bigint, Address>;
  ofLaunchers?: Map<bigint, Address>;
  failLogs?: boolean | Address;
  contracts?: Record<string, Record<string, unknown>>;
}

function fakeClient({
  flapFactory = FACTORY,
  ofFactory = OF_FACTORY,
  head = 25_000n,
  launchers = new Map([[12_000n, LAUNCHER], [20_000n, UNLAUNCHED]]),
  ofLaunchers = new Map([[15_000n, OF_LAUNCHER]]),
  failLogs,
  contracts,
}: FakeOptions = {}) {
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
    [OF_LAUNCHER]: { shareToken: OF_SHARE, launchedToken: LAUNCHED_TOKEN },
    [OF_SHARE]: { underlying: LAUNCHED_TOKEN, name: "Confidential FOUR", symbol: "cFOUR" },
  };
  const client = {
    getBlockNumber: async () => head,
    getLogs: async ({ address, fromBlock, toBlock }: { address: Address; fromBlock: bigint; toBlock: bigint }) => {
      stats.getLogs++;
      if (failLogs === true || failLogs === address) throw new Error("history pruned");
      const byFactory = address === flapFactory ? launchers : address === ofFactory ? ofLaunchers : new Map<bigint, Address>();
      return [...byFactory]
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
  factories: [
    { name: "CipherRaise", address: FACTORY, fromBlock: 10_000n, event: LAUNCHER_CREATED_EVENT },
    { name: "OpenFour", address: OF_FACTORY, fromBlock: 10_000n, event: OPENFOUR_LAUNCHER_CREATED_EVENT },
  ],
  quoteTokens,
});

test("scans the factory from its deployment block to the head in bounded windows", async () => {
  const { client, stats } = fakeClient({ head: 45_000n });
  assert.deepEqual(await scanFactoryLaunchers(client, FACTORY, 10_000n), { launchers: [LAUNCHER, UNLAUNCHED], scannedTo: 45_000n });
  assert.equal(stats.getLogs, 4);
});

test("a replaced factory is read only up to the block its successor was deployed at", async () => {
  const { client, stats } = fakeClient({ head: 9_000_000n });
  const windowed = { launchers: [LAUNCHER, UNLAUNCHED], scannedTo: 25_000n };
  assert.deepEqual(await scanFactoryLaunchers(client, FACTORY, 10_000n, LAUNCHER_CREATED_EVENT, 25_000n), windowed);
  assert.equal(stats.getLogs, 2);
  assert.deepEqual(await scanFactoryLaunchers(client, FACTORY, 25_001n, LAUNCHER_CREATED_EVENT, 25_000n), { launchers: [], scannedTo: 25_000n });
  assert.equal(stats.getLogs, 2);

  const { cipherraise, openfour, previousDeployments: flap } = DEPLOYMENTS;
  const until = (address: string) => DEPLOYED_PROVENANCE.factories.find((f) => f.address === address)!.toBlock;
  assert.equal(until(cipherraise.launcherFactory), undefined);
  assert.equal(until(openfour.launcherFactory), undefined);
  assert.equal(until(flap.v3_2_0.launcherFactory), BigInt(cipherraise.blockNumber));
  assert.equal(until(flap.v2_0_0.launcherFactory), BigInt(flap.v3_0_0.blockNumber));
  assert.equal(until(openfour.previousFactories.openfour_v1_4_0.launcherFactory), BigInt(openfour.blockNumber));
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
    source: { kind: "share", launcher: LAUNCHER, factory: "CipherRaise" },
  });
});

const VAULT = addr(0x7a);
const throughVault = (over: Record<string, Record<string, unknown>> = {}) => {
  const fake = fakeClient();
  Object.assign(fake.state, {
    [PORTAL_ADDRESS]: { getLaunchVault: [VAULT, addr(0x7b)], getLauncher: { launcherFactory: FACTORY } },
    [VAULT]: { launcher: LAUNCHER },
    ...over,
  });
  return fake;
};

test("finds the raise of a share through its tax vault, without reading any history", async () => {
  const { client, stats } = throughVault();
  const check = await checkCToken(client, SHARE, source());
  assert.deepEqual(check.status === "trusted" && check.token.source, { kind: "share", launcher: LAUNCHER, factory: "CipherRaise" });
  assert.equal(stats.getLogs, 0);
});

test("a vault cannot vouch for a launcher another factory made, or for a share the launcher does not name", async () => {
  const forged = { [FAKE]: { underlying: WBNB_ADDRESS, name: "Confidential MOON", symbol: "cMOON", shareToken: FAKE, launchedToken: WBNB_ADDRESS } };
  for (const [candidate, over] of [
    // The vault names a launcher that agrees with the fake share, but the Portal records a factory that is not ours.
    [FAKE, { ...forged, [VAULT]: { launcher: FAKE }, [PORTAL_ADDRESS]: { getLaunchVault: [VAULT, addr(0x7b)], getLauncher: { launcherFactory: FAKE } } }],
    // The vault names a real launcher of ours, which has a different share.
    [FAKE, forged],
  ] as const) {
    const { client, stats } = throughVault(over);
    assert.equal((await checkCToken(client, candidate, source())).status, "untrusted");
    assert.ok(stats.getLogs > 0, "falls back to the factories' history");
  }
});

const flapV2 = DEPLOYMENTS.previousDeployments.v2_0_0;
const { previousFactories, run: run7 } = DEPLOYMENTS.openfour;
const run5Factory = previousFactories.openfour_v1_0_0;
for (const [name, factory, run] of [
  ["Flap v2", flapV2, flapV2.livePhase3E2E.run1],
  ["Run 5", run5Factory, run5Factory.run],
  ["Run 7", previousFactories.openfour_v1_1_0, run7],
] as const) {
  test(`${name} shares require original factory evidence and the matching underlying`, async () => {
    const head = BigInt(DEPLOYMENTS.openfour.blockNumber);
    const token = "launchedToken" in run ? run.launchedToken : run.token;
    const options = {
      head,
      ...(factory === flapV2 ? { flapFactory: factory.launcherFactory as Address } : { ofFactory: factory.launcherFactory as Address }),
      contracts: {
        [run.launcher]: { shareToken: run.shareToken, launchedToken: token },
        [run.shareToken]: { underlying: token, name: "Test share", symbol: "cTEST" },
        [token]: { symbol: "TEST" },
      },
    };
    const logs = new Map([[BigInt(factory.blockNumber) + 1n, run.launcher as Address]]);
    const { client, state } = fakeClient({ ...options, ...(factory === flapV2 ? { launchers: logs } : { ofLaunchers: logs }) });
    const share = run.shareToken as Address;
    const result = await checkCToken(client, share);
    assert.equal(result.status, "trusted");
    assert.equal(result.token.source.kind, "share");
    assert.equal(result.token.source.launcher, run.launcher);
    const missing = fakeClient({ ...options, launchers: new Map(), ofLaunchers: new Map() });
    assert.equal((await checkCToken(missing.client, share)).status, "untrusted");
    state[share].underlying = WBNB_ADDRESS;
    assert.equal((await checkCToken(client, share)).status, "untrusted");
  });
}

test("accepts the share token of a launcher the OpenFour factory created", async () => {
  const { client } = fakeClient();
  const check = await checkCToken(client, OF_SHARE, source());
  assert.equal(check.status, "trusted");
  assert.deepEqual(check.status === "trusted" && check.token.source, { kind: "share", launcher: OF_LAUNCHER, factory: "OpenFour" });
});

test("refuses an OpenFour launcher's address pasted in place of its share token", async () => {
  const { client } = fakeClient();
  assert.equal((await checkCToken(client, OF_LAUNCHER, source())).status, "untrusted");
});

test("trusts a share token found in one factory while the other factory's scan fails", async () => {
  const { client } = fakeClient({ failLogs: OF_FACTORY });
  assert.equal((await checkCToken(client, SHARE, source())).status, "trusted");
});

test("answers as soon as one factory has the token, without waiting for the slower ones", { timeout: 2_000 }, async () => {
  const { client } = fakeClient();
  const getLogs = client.getLogs;
  const slow = Object.assign(client, {
    getLogs: (args: { address: Address }) => args.address === OF_FACTORY ? new Promise(() => {}) : getLogs(args as never),
  }) as PublicClient;
  assert.equal((await checkCToken(slow, SHARE, source())).status, "trusted");
});

test("refuses an unknown token when any factory scan fails, since the missing factory might hold it", async () => {
  const { client } = fakeClient({ failLogs: OF_FACTORY });
  const check = await checkCToken(client, FAKE, source());
  assert.equal(check.status, "untrusted");
  assert.match(check.status === "untrusted" ? check.reason : "", /Could not read the launcher factories/);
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
  assert.match(check.status === "untrusted" ? check.reason : "", /Could not read the launcher factories/);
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
  assert.deepEqual(check.status === "trusted" && check.token.source, { kind: "share", launcher: UNLAUNCHED, factory: "CipherRaise" });
  assert.equal(stats.getLogs, calls);
});

test("the share scan covers every factory in the deployment record", () => {
  const scanned = DEPLOYED_PROVENANCE.factories.map((f) => f.address.toLowerCase());
  const { cipherraise, openfour, previousDeployments } = DEPLOYMENTS;
  for (const record of [cipherraise, previousDeployments.v3_2_0, previousDeployments.v3_0_0, previousDeployments.v2_0_0, openfour, ...Object.values(openfour.previousFactories)]) {
    assert.ok(scanned.includes(record.launcherFactory.toLowerCase()), record.version);
  }
});
