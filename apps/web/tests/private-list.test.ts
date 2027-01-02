import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { verifyProof } from "@semaphore-protocol/proof";
import { decodeAbiParameters, parseAbiParameters, zeroAddress, type Address } from "viem";
import { DEPLOYMENTS, LAUNCHER_FACTORY_ADDRESS } from "../src/lib/contracts.ts";
import { FLAP_DEFAULTS, FLAP_RAISE_CONFIG, flapRequest } from "../src/lib/create-request.ts";
import { DEPLOYED_PROVENANCE } from "../src/lib/ctoken-provenance.ts";
import { joinList } from "../src/lib/join-list.ts";
import {
  LIST_FACTORY_ADDRESS, LIST_FACTORY_BLOCK, WHITELIST_ADDRESS, codesFromHash, codesProblem, listLink, parseCodes, readCodes, readMember, saveCodes,
  saveMember,
} from "../src/lib/member-list.ts";
import { listRoot, newMember, proveMembership, toSemaphoreProof } from "../src/lib/private-whitelist.ts";
import { FLAP_FACTORIES } from "../src/lib/raise-provenance.ts";
import record from "../src/data/whitelist.json" with { type: "json" };

// snarkjs keeps worker threads open, and the test run would wait for them.
after(() => (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate());

const file = (name: string) => new URL(`../public/semaphore/${name}`, import.meta.url).pathname;
const artifacts = { wasm: file("semaphore-16.wasm"), zkey: file("semaphore-16.zkey") };
const raise = "0x00000000000000000000000000000000000000a1" as Address;
const wallet = "0x00000000000000000000000000000000000000b2" as Address;
const members = [newMember(), newMember(), newMember()];
const codes = members.map((m) => m.code);

function memory(): Storage {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } as unknown as Storage;
}

test("the site repeats the deployment record, and knows raises from the list factory", () => {
  const { launcherFactory, privateWhitelist, blockNumber } = DEPLOYMENTS.whitelist;
  assert.deepEqual(record, { launcherFactory, privateWhitelist, blockNumber });
  const factory = FLAP_FACTORIES.find((f) => f.factory === LIST_FACTORY_ADDRESS);
  assert.equal(factory?.whitelist, WHITELIST_ADDRESS);
  assert.deepEqual(factory?.adapters, FLAP_FACTORIES[0].adapters);
  assert.equal(FLAP_FACTORIES[0].whitelist, undefined);
  const known = DEPLOYED_PROVENANCE.factories.find((f) => f.address === LIST_FACTORY_ADDRESS);
  assert.deepEqual([known?.fromBlock, known?.toBlock], [BigInt(LIST_FACTORY_BLOCK), undefined]);
});

test("the proving files are the published ones", () => {
  const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
  assert.equal(sha(artifacts.wasm), "06df31461d17db86897fc234f0e6e5f5e2f6add1b8c821b5c6ae75030b3e0d7c");
  assert.equal(sha(artifacts.zkey), "948763c7315a337b7722c0344a28af4be66fbbc618474d6dbe9036e799d1a3b5");
});

test("codes can be pasted one per line, with commas or with spaces", () => {
  assert.deepEqual(parseCodes(` ${codes[0]}\n${codes[1]}, ${codes[2]};\n\n`), codes);
  assert.deepEqual(parseCodes("  \n"), []);
});

test("a list the contract or a member could not use is refused with a reason", () => {
  assert.equal(codesProblem(codes), null);
  assert.match(codesProblem([])!, /at least two/);
  assert.match(codesProblem([codes[0]])!, /at least two/);
  assert.match(codesProblem([codes[0], codes[0]])!, /twice/);
  assert.match(codesProblem([codes[0], "hello"])!, /"hello" is not a member code/);
  assert.match(codesProblem([codes[0], "0"])!, /not a member code/);
  assert.match(codesProblem([codes[0], (2n ** 255n).toString()])!, /not a member code/);
});

test("a member link carries the list behind the #, which browsers never send", () => {
  const link = new URL(listLink("https://cipherraise.vercel.app", raise, codes));
  assert.equal(link.pathname, `/raise/${raise}`);
  assert.equal(link.search, "");
  assert.deepEqual(codesFromHash(link.hash), codes);
  assert.deepEqual(codesFromHash(listLink("https://a.b", raise, ["1", codes[0]]).split("/raise/")[1].slice(42)), ["1", codes[0]]);
});

test("a broken or unrelated # part gives no list", () => {
  for (const hash of ["", "#contribute", "#list=", "#list=abc", `#list=${"!".repeat(43)}`]) assert.deepEqual(codesFromHash(hash), [], hash);
});

test("the browser keeps one member and one list per raise, and ignores damaged entries", () => {
  const storage = memory();
  assert.equal(readMember(storage), null);
  saveMember(storage, members[0]);
  assert.deepEqual(readMember(storage), members[0]);
  saveCodes(storage, raise, codes);
  assert.deepEqual(readCodes(storage, raise.toUpperCase().replace("0X", "0x")), codes);
  assert.deepEqual(readCodes(storage, wallet), []);
  storage.setItem("cipherraise.member", "{");
  assert.equal(readMember(storage), null);
  storage.setItem("cipherraise.member", JSON.stringify({ secret: 1 }));
  assert.equal(readMember(storage), null);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } as unknown as Storage;
  assert.equal(readMember(blocked), null);
  assert.deepEqual(readCodes(blocked, raise), []);
  assert.throws(() => saveMember(blocked, members[0]), /cannot keep/);
});

test("a raise with a private list sends the same terms, then the fingerprint", () => {
  const form = { ...FLAP_DEFAULTS, salt: `0x${"1".repeat(64)}` };
  const root = BigInt(listRoot(codes));
  const plain = flapRequest(form, wallet, 1n);
  const listed = flapRequest(form, wallet, 1n, LIST_FACTORY_ADDRESS, root);
  assert.equal(plain.args[0], LAUNCHER_FACTORY_ADDRESS);
  assert.equal(listed.args[0], LIST_FACTORY_ADDRESS);
  const [terms] = decodeAbiParameters(FLAP_RAISE_CONFIG, plain.args[1]);
  const [config] = decodeAbiParameters(parseAbiParameters(
    "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration, uint16 minContributors, uint256 whitelistRoot)",
  ), listed.args[1]);
  assert.deepEqual(config, { ...terms, whitelistRoot: root });
});

function chain({ used = false, open = true } = {}) {
  const calls: { functionName: string; args: readonly unknown[] }[] = [];
  const hash = `0x${"9".repeat(64)}` as const;
  const client = {
    readContract: async ({ functionName }: { functionName: string }) => ({ state: open ? 0 : 1, nullifierUsed: used })[functionName],
    getBlock: async () => ({ timestamp: 1n }),
    simulateContract: async (request: never) => void calls.push(request),
    waitForTransactionReceipt: async () => ({ status: "success", transactionHash: hash }),
  };
  const writes: unknown[] = [];
  const signer = { writeContract: async (request: unknown) => { writes.push(request); return hash; } };
  return { calls, writes, hash, ctx: { client, wallet: signer, account: wallet, onStatus() {} } as never };
}
const target = { address: raise, saleDeadline: 100n };
const prove = (input: Parameters<typeof proveMembership>[0]) => proveMembership({ ...input, artifacts });

test("joining sends a valid proof for this wallet and raise, and nothing about the member", async () => {
  const { calls, writes, hash, ctx } = chain();
  assert.equal(await joinList(ctx, target, { secret: members[1].secret, codes, prove }), hash);
  assert.equal(writes.length, 1);
  const [{ functionName, args }] = calls;
  const [toRaise, toWallet, nullifier, points] = args as [Address, Address, bigint, readonly bigint[]];
  assert.deepEqual([functionName, toRaise, toWallet], ["join", raise, wallet]);
  const proof = { root: listRoot(codes), nullifier: String(nullifier), points: points.map(String) };
  assert.ok(await verifyProof(toSemaphoreProof(proof, wallet, { chainId: 97, whitelist: WHITELIST_ADDRESS, raise })));
  assert.ok(!args.flat().map(String).some((value) => codes.includes(value)));
});

test("a member who already joined with another wallet, or comes too late, sends nothing", async () => {
  const second = chain({ used: true });
  await assert.rejects(joinList(second.ctx, target, { secret: members[1].secret, codes, prove }), /another wallet/);
  const late = chain({ open: false });
  await assert.rejects(joinList(late.ctx, target, { secret: members[1].secret, codes, prove }), /closed/);
  assert.equal(second.writes.length + late.writes.length, 0);
  assert.notEqual(WHITELIST_ADDRESS, zeroAddress);
});
