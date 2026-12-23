import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneRuntimeCode, presetFor, raiseAmountFor, verifyFactoryLauncher, type LauncherOrigin } from "./openfour-sign-launch.ts";
import { blobsHash, SEALED_PRESET_ID, sealedBlobs } from "./openfour-modules.ts";
import deployment from "../contracts/deployments/bsc-testnet.json" with { type: "json" };
import type { Address } from "viem";

const origin: LauncherOrigin = {
  implementation: "0x66fD0d04812A0c05A12a8e60f44e0771fC571901",
  factory: "0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962",
  factoryBlock: 100n,
  wbnb: "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd",
};
const launcher = "0x5358B50B6cC1448A979932B2472091Bc3AF5f26C";
const adapter = "0xD329064C18AaB4338d8e4D17Adb193e268fD60A6";
const attacker = "0x000000000000000000000000000000000000dEaD";

function chain(opts: { code: string; created?: boolean; allowed?: boolean; underlying?: string; launcherAdapter?: string; prunedBelow?: bigint; createdAt?: bigint; head?: bigint; implementation?: string }) {
  const calls: string[] = [];
  const client = {
    getCode: async () => opts.code,
    getBlockNumber: async () => opts.head ?? 25_099n,
    getLogs: async ({ address, args, fromBlock, toBlock }: { address: string; args: { launcher: string }; fromBlock: bigint; toBlock: bigint }) => {
      calls.push(`logs ${fromBlock}-${toBlock}`);
      assert.ok(toBlock - fromBlock < 10_000n);
      if (opts.prunedBelow !== undefined && fromBlock < opts.prunedBelow) throw new Error("history has been pruned");
      const createdAt = opts.createdAt ?? 150n;
      if (!opts.created || createdAt < fromBlock || createdAt > toBlock) return [];
      return [{ address, args: { launcher: args.launcher, creator: attacker, quoteAdapter: adapter } }];
    },
    readContract: async ({ address, functionName }: { address: string; functionName: string }) => {
      calls.push(`${functionName}@${address}`);
      if (functionName === "implementation") return opts.implementation ?? origin.implementation;
      if (functionName === "allowedQuoteAdapters") return opts.allowed ?? true;
      if (functionName === "quoteAdapter") return opts.launcherAdapter ?? adapter;
      if (functionName === "underlyingToken") return opts.underlying ?? origin.wbnb;
      throw new Error(`unexpected read ${functionName}`);
    },
  };
  return { client: client as unknown as Parameters<typeof verifyFactoryLauncher>[0], calls };
}

test("each supported clone uses its own factory and deployment block, never the retired v1.0 factory", async () => {
  const { openfour } = deployment;
  for (const record of [openfour, openfour.previousFactories.openfour_v1_2_0, openfour.previousFactories.openfour_v1_1_0]) {
    const start = BigInt(record.blockNumber);
    const { client, calls } = chain({
      code: cloneRuntimeCode(record.launcherImplementation as Address),
      implementation: record.launcherImplementation,
      head: start + 100n, createdAt: start, created: true,
    });
    assert.equal(await verifyFactoryLauncher(client, launcher), adapter);
    assert.equal(calls[0], `implementation@${record.launcherFactory}`);
    assert.equal(calls[1], `logs ${start}-${start + 100n}`);
    assert.ok(calls.includes(`allowedQuoteAdapters@${record.launcherFactory}`));
  }
  const old = openfour.previousFactories.openfour_v1_0_0;
  const { client, calls } = chain({ code: cloneRuntimeCode(old.launcherImplementation as Address) });
  await assert.rejects(verifyFactoryLauncher(client, launcher), /not a LibClone clone/);
  assert.deepEqual(calls, []);
});

test("refuses a proxy to attacker code that carries the implementation bytes, before reading from it", async () => {
  const proxy = `0x363d3d373d3d3d363d73${attacker.slice(2)}5af43d82803e903d91602b57fd5bf3`;
  const spoof = `${proxy}${origin.implementation.slice(2)}`;
  assert.equal((spoof.length - 2) / 2, 65);
  const { client, calls } = chain({ code: spoof, created: true });
  await assert.rejects(verifyFactoryLauncher(client, launcher, origin), /not a LibClone clone/);
  assert.deepEqual(calls, []);
});

test("accepts a clone the factory created with an allowed WBNB adapter", async () => {
  const { client, calls } = chain({ code: cloneRuntimeCode(origin.implementation), created: true });
  assert.equal(await verifyFactoryLauncher(client, launcher, origin), adapter);
  assert.deepEqual(calls.filter((c) => c.startsWith("logs")), ["logs 15100-25099", "logs 5100-15099", "logs 100-5099"]);
});

test("matches the clone code of the factory's run-7 launcher on BSC Testnet", () => {
  assert.equal(
    cloneRuntimeCode(origin.implementation),
    "0x3d3d3d3d363d3d37363d7366fd0d04812a0c05a12a8e60f44e0771fc5719015af43d3d93803e602a57fd5bf3",
  );
});

test("refuses a direct clone the factory never created", async () => {
  const { client } = chain({ code: cloneRuntimeCode(origin.implementation), created: false });
  await assert.rejects(verifyFactoryLauncher(client, launcher, origin), /never emitted OpenFourLauncherCreated/);
});

test("refuses a quote adapter the factory does not allow or that does not unwrap to WBNB", async () => {
  const code = cloneRuntimeCode(origin.implementation);
  await assert.rejects(verifyFactoryLauncher(chain({ code, created: true, allowed: false }).client, launcher, origin), /not one the factory allows/);
  await assert.rejects(verifyFactoryLauncher(chain({ code, created: true, launcherAdapter: attacker }).client, launcher, origin), /not one the factory allows/);
  await assert.rejects(verifyFactoryLauncher(chain({ code, created: true, underlying: attacker }).client, launcher, origin), /does not unwrap to WBNB/);
});

test("keeps the factory event when another window in the same batch fails", async () => {
  const { client } = chain({ code: cloneRuntimeCode(origin.implementation), created: true, createdAt: 20_000n, prunedBelow: 10_000n });
  assert.equal(await verifyFactoryLauncher(client, launcher, origin), adapter);
});

test("names the unread windows when the event is not found and some windows failed", async () => {
  const { client } = chain({ code: cloneRuntimeCode(origin.implementation), created: true, prunedBelow: 10_000n });
  await assert.rejects(verifyFactoryLauncher(client, launcher, origin), /blocks 5100-15099, 100-5099.*archive RPC/);
});

test("the signed raise amount is taken from what the pool gets, so an oversubscribed raise can launch", () => {
  assert.equal(raiseAmountFor(1_000n, 2_000n, 10n), 9_890n);
  assert.equal(raiseAmountFor(2_000n, 2_000n, 10n), 19_780n);
  assert.equal(raiseAmountFor(9_000n, 2_000n, 10n), 19_780n);
});

test("the signer fills in the settings a raise committed to, and refuses anything else", () => {
  const empty = { tokenParams: "0x", vaultParams: "0x", curveParams: "0x", tradeParams: "0x", migrateParams: "0x", customDataParams: "0x" } as const;
  const standard = { presetId: 7n, blobs: empty };
  const sealed = sealedBlobs(launcher, origin.factory);
  assert.deepEqual(presetFor({ launcher, factory: origin.factory, presetId: 7n, paramsHash: blobsHash(empty), standard }), empty);
  assert.deepEqual(presetFor({ launcher, factory: origin.factory, presetId: SEALED_PRESET_ID, paramsHash: blobsHash(sealed), standard }), sealed);
  const refused = [
    { launcher, presetId: 7n, paramsHash: blobsHash(sealed) },
    { launcher, presetId: SEALED_PRESET_ID, paramsHash: blobsHash(empty) },
    { launcher: attacker, presetId: SEALED_PRESET_ID, paramsHash: blobsHash(sealed) },
  ] as const;
  for (const raise of refused) assert.throws(() => presetFor({ factory: origin.factory, standard, ...raise }), /nothing was signed/);
});
