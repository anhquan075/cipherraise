// Shows on BSC testnet that a contributor can let another wallet read their contribution, and take that back.
//
//   PRIVATE_KEY=0x... tsx scripts/share-view-live.ts <run dir with accounts.private.json> <out dir>
//
// Uses two scripted wallets of a finished run and a new viewer wallet that never holds BNB. It prints and writes pass
// or fail and the two transaction hashes. It never prints or writes an amount.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import { createPublicClient, createWalletClient, http, numberToHex, parseAbi, toFunctionSelector, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet as chain } from "viem/chains";
import { classifyDecrypt } from "./amount-leak.ts";
import { evidenceWallets } from "./evidence-wallets.ts";

const [runDir, outDir] = process.argv.slice(2);
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!runDir || !outDir || !key) throw new Error("usage: PRIVATE_KEY=0x... tsx scripts/share-view-live.ts <run dir> <out dir>");
const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const client = createPublicClient({ chain, transport });
assert.equal(await client.getChainId(), 97);

const { launcher, wallets } = JSON.parse(readFileSync(join(runDir, "addresses.json"), "utf8")) as { launcher: Address; wallets: Address[] };
const keys = evidenceWallets(runDir, key, wallets.length, true);
const [owner, other] = [privateKeyToAccount(keys[0]), privateKeyToAccount(keys[1])];
const viewerKey = generatePrivateKey();
const viewer = privateKeyToAccount(viewerKey);

// The SDK looks up the share on chain twice and stops by itself when there is none. A viewer could remove both checks,
// so this client answers them as if a share existed. Whatever refuses after that is Zama's service.
const until = new Date(Date.now() + 24 * 3_600_000);
const untilSeconds = BigInt(Math.floor(until.getTime() / 1000));
const EXPIRY = toFunctionSelector("getUserDecryptionDelegationExpirationDate(address,address,address)");
const ALLOWED = toFunctionSelector("isHandleDelegatedForUserDecryption(address,address,address,bytes32)");
const faked = { expiry: 0, allowed: 0 };
function forgedAnswer(method: string, params: unknown): Hex | undefined {
  const data = method === "eth_call" ? (params as [{ data?: string }])[0].data : undefined;
  if (data?.startsWith(EXPIRY)) return faked.expiry += 1, numberToHex(untilSeconds, { size: 32 });
  if (data?.startsWith(ALLOWED)) return faked.allowed += 1, numberToHex(1, { size: 32 });
}
// Zama's worker reads the chain through a URL of its own, so the forged answers come from a local RPC server.
const forger = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const answer = async ({ id, method, params }: { id: number; method: string; params: unknown }) => {
    try {
      return { jsonrpc: "2.0", id, result: forgedAnswer(method, params) ?? await client.request({ method, params } as never) };
    } catch (error) {
      return { jsonrpc: "2.0", id, error: { code: -32000, message: error instanceof Error ? error.message.split("\n")[0] : "error" } };
    }
  };
  const asked = JSON.parse(body);
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(Array.isArray(asked) ? await Promise.all(asked.map(answer)) : await answer(asked)));
});
await new Promise<void>(resolve => forger.listen(0, "127.0.0.1", resolve));
const forgedUrl = `http://127.0.0.1:${(forger.address() as AddressInfo).port}`;

// Each call gets its own SDK, so nothing is answered from an earlier read's cache.
async function withSdk<T>(account: ReturnType<typeof privateKeyToAccount>, run: (sdk: ZamaSDK) => Promise<T>, forged = false) {
  const zamaChain = forged ? { ...bscTestnet, network: forgedUrl } : bscTestnet;
  const sdk = new ZamaSDK(createConfig({
    chains: [zamaChain as typeof bscTestnet],
    publicClient: forged ? createPublicClient({ chain, transport: http(forgedUrl) }) : client,
    walletClient: createWalletClient({ account, chain, transport }),
    relayers: { [bscTestnet.id]: node() },
  }));
  try { return await run(sdk); } finally { sdk.terminate(); }
}
const handleOf = (wallet: Address) => client.readContract({
  address: launcher, abi: parseAbi(["function contributions(address) view returns (bytes32)"]), functionName: "contributions", args: [wallet],
}) as Promise<Hex>;
const [handle, otherHandle] = await Promise.all([handleOf(owner.address), handleOf(other.address)]);
assert.ok(!/^0x0+$/.test(handle) && !/^0x0+$/.test(otherHandle), "both wallets need a contribution on this raise");

/** The viewer's attempt with the SDK's own checks bypassed, so the answer is Zama's. */
async function viewerReads(h: Hex, delegator: Address) {
  const asked = { ...faked };
  const result = await withSdk(viewer, sdk =>
    sdk.decryption.delegatedDecryptValues([{ encryptedValue: h, contractAddress: launcher }], delegator, { waitForPropagation: false } as never)
      .then(values => ({ ok: true as const, value: BigInt(values[h] as bigint) }), error => ({ ok: false as const, error })), true);
  if (faked.expiry === asked.expiry || faked.allowed === asked.allowed) throw new Error("the SDK's own checks were not bypassed, so this run proves nothing");
  return result;
}
const describe = (r: { ok: true } | { ok: false; error: unknown }) => {
  const outcome = classifyDecrypt(r);
  return outcome === "refused" ? "Zama refused" : outcome;
};
const refused = (r: { ok: true } | { ok: false; error: unknown }) => classifyDecrypt(r) === "refused";
/** Asks until Zama refuses or two minutes pass, and says how long that took. */
async function refusedAfter(h: Hex, delegator: Address) {
  const from = Date.now();
  for (;;) {
    const result = await viewerReads(h, delegator);
    const seconds = Math.round((Date.now() - from) / 1000);
    if (refused(result) || seconds > 90) return { result, seconds };
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
}

const lines: string[] = [];
const checks: boolean[] = [];
const report = (name: string, ok: boolean, detail = "") => {
  checks.push(ok);
  lines.push(`${ok ? "pass" : "FAIL"}: ${name}${detail && ` · ${detail}`}`);
  console.log(lines.at(-1));
};

const before = await viewerReads(handle, owner.address);
report("before sharing, the viewer is refused", refused(before), describe(before));

const { shared, own } = await withSdk(owner, async sdk => {
  const tx = await sdk.delegations.delegateDecryption({ contractAddress: launcher, delegateAddress: viewer.address, expirationDate: until });
  const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: launcher }]);
  return { shared: tx.txHash, own: BigInt(values[handle] as bigint) };
});
const status = await withSdk(viewer, sdk => sdk.delegations.getStatus({ contractAddress: launcher, delegatorAddress: owner.address, delegateAddress: viewer.address }));
report("the contributor shares for one day", status.isActive && status.expiryTimestamp === untilSeconds, shared);

const waiting = Date.now();
const during = await withSdk(viewer, sdk => sdk.decryption.delegatedDecryptValues([{ encryptedValue: handle, contractAddress: launcher }], owner.address)
  .then(values => ({ ok: true as const, value: BigInt(values[handle] as bigint) }), error => ({ ok: false as const, error })));
report("the viewer reads the same amount as the contributor", during.ok && during.value === own && own > 0n, `${describe(during)} after ${Math.round((Date.now() - waiting) / 1000)} s`);
const forcedDuring = await viewerReads(handle, owner.address);
report("the same request with the SDK's own checks forged also works while the share is active", forcedDuring.ok, describe(forcedDuring));

const elsewhere = await viewerReads(otherHandle, other.address);
report("the viewer is refused on another contributor", refused(elsewhere), describe(elsewhere));
const crossed = await viewerReads(otherHandle, owner.address);
report("the viewer cannot use this share to open another contributor's amount", refused(crossed), describe(crossed));

const stopped = await withSdk(owner, sdk => sdk.delegations.revokeDelegation({ contractAddress: launcher, delegateAddress: viewer.address }));
report("the contributor stops sharing", true, stopped.txHash);
const after = await refusedAfter(handle, owner.address);
report("after that, the viewer is refused", refused(after.result), `${describe(after.result)}, ${after.seconds} s after the transaction confirmed`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "checks.txt"), `${lines.join("\n")}\n`);
writeFileSync(join(outDir, "addresses.json"), `${JSON.stringify({ launcher, contributor: owner.address, otherContributor: other.address, viewer: viewer.address, share: shared, stop: stopped.txHash }, null, 2)}\n`);
process.exit(checks.every(Boolean) ? 0 : 1);
