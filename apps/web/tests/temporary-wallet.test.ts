import assert from "node:assert/strict";
import { test } from "node:test";
import { custom, parseTransaction, recoverMessageAddress, recoverTransactionAddress, recoverTypedDataAddress, toHex, type Hex } from "viem";
import { createTemporaryWallet } from "../src/lib/temporary-wallet.ts";

const TO = "0x00000000000000000000000000000000000000aa";

function setup(quoted = 100_000_000n, items = new Map<string, string>()) {
  const raw: Hex[] = [];
  const asked: string[] = [];
  const storage = {
    getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k),
  };
  const transport = custom({
    async request({ method, params }: { method: string; params?: unknown[] }) {
      asked.push(method);
      if (method === "eth_gasPrice") return toHex(quoted);
      if (method === "eth_chainId") return "0x61";
      if (method === "eth_getTransactionCount") return "0x7";
      if (method === "eth_estimateGas") return "0x5208";
      if (method === "eth_blockNumber") return "0x10";
      if (method === "eth_sendRawTransaction") return raw.push((params as Hex[])[0]!), `0x${"1".repeat(64)}`;
      throw new Error(`unexpected ${method}`);
    },
  }, { retryCount: 0 });
  return { wallet: createTemporaryWallet({ storage: () => storage, transport }), raw, asked, items, transport, storage };
}
const refuses = (code: number) => (err: { code?: number }) => err.code === code;

test("no key exists until the visitor asks for one, and later visits get the same address", async () => {
  const { wallet, items, transport, storage } = setup();
  assert.deepEqual(await wallet.request({ method: "eth_accounts" }), []);
  assert.equal(items.size, 0);
  const [address] = await wallet.request({ method: "eth_requestAccounts" }) as string[];
  assert.match(address!, /^0x[0-9a-fA-F]{40}$/);
  assert.deepEqual(await wallet.request({ method: "eth_accounts" }), [address]);

  const nextVisit = createTemporaryWallet({ storage: () => storage, transport });
  assert.equal(nextVisit.connected(), true);
  nextVisit.disconnect();
  assert.equal(nextVisit.connected(), false);
  assert.deepEqual(await nextVisit.request({ method: "eth_accounts" }), []);
  // Disconnecting keeps the key: the test BNB on it can only be claimed once.
  assert.deepEqual(await nextVisit.request({ method: "eth_requestAccounts" }), [address]);
});

test("two visitors never get the same wallet", async () => {
  const [a, b] = await Promise.all([setup(), setup()].map(({ wallet }) => wallet.request({ method: "eth_requestAccounts" })));
  assert.notDeepEqual(a, b);
});

test("a transaction is signed here and only for BSC Testnet", async () => {
  const { wallet, raw } = setup();
  const [from] = await wallet.request({ method: "eth_requestAccounts" }) as [Hex];
  await wallet.request({ method: "eth_sendTransaction", params: [{ from, to: TO, data: "0x1234", value: "0x5", gas: "0x30d40" }] });
  const sent = parseTransaction(raw[0]!);
  assert.equal(sent.chainId, 97);
  assert.equal(sent.to, TO);
  assert.equal(sent.data, "0x1234");
  assert.equal(sent.value, 5n);
  assert.equal(sent.gas, 200_000n);
  assert.equal(await recoverTransactionAddress({ serializedTransaction: raw[0] as never }), from);
});

test("a zero gas quote does not leave the transaction stuck", async () => {
  const { wallet, raw } = setup(0n);
  const [from] = await wallet.request({ method: "eth_requestAccounts" }) as [Hex];
  await wallet.request({ method: "eth_sendTransaction", params: [{ from, to: TO }] });
  assert.equal(parseTransaction(raw[0]!).gasPrice, 100_000_000n);
});

test("it refuses other chains, other senders and blind signatures", async () => {
  const { wallet, raw, asked } = setup();
  const [from] = await wallet.request({ method: "eth_requestAccounts" }) as [Hex];
  await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] });
  await assert.rejects(wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] }), refuses(4902));
  await assert.rejects(wallet.request({ method: "eth_sendTransaction", params: [{ from, to: TO, chainId: "0x38" }] }), refuses(4901));
  await assert.rejects(wallet.request({ method: "eth_sendTransaction", params: [{ from: TO, to: TO }] }), refuses(4100));
  for (const method of ["eth_sign", "eth_signTransaction", "eth_sendRawTransaction", "wallet_sendCalls", "personal_unlockAccount"]) {
    await assert.rejects(wallet.request({ method, params: [] }), refuses(4200), method);
  }
  assert.equal(raw.length, 0);
  assert.deepEqual(asked, []);
  assert.equal(await wallet.request({ method: "eth_blockNumber" }), "0x10");
});

test("nothing is signed while it is disconnected", async () => {
  const { wallet } = setup();
  const [from] = await wallet.request({ method: "eth_requestAccounts" }) as [Hex];
  wallet.disconnect();
  await assert.rejects(wallet.request({ method: "eth_sendTransaction", params: [{ from, to: TO }] }), refuses(4100));
  await assert.rejects(wallet.request({ method: "personal_sign", params: ["0x01", from] }), refuses(4100));
});

test("it signs messages and the typed data a decryption needs", async () => {
  const { wallet } = setup();
  const [from] = await wallet.request({ method: "eth_requestAccounts" }) as [Hex];
  const signature = await wallet.request({ method: "personal_sign", params: [toHex("hello"), from] }) as Hex;
  assert.equal(await recoverMessageAddress({ message: "hello", signature }), from);
  const typed = {
    domain: { name: "Decryption", version: "1", chainId: 97, verifyingContract: TO as Hex }, primaryType: "Permit" as const,
    types: { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }], Permit: [{ name: "days", type: "uint256" }] },
    message: { days: "1" },
  };
  const permit = await wallet.request({ method: "eth_signTypedData_v4", params: [from, JSON.stringify(typed)] }) as Hex;
  assert.equal(await recoverTypedDataAddress({ ...typed, message: { days: 1n }, signature: permit }), from);
});

test("a damaged key is replaced, and blocked storage gives a readable error", async () => {
  const damaged = setup(undefined, new Map([["cipherraise.temporary-wallet", "0x12"]]));
  assert.match((await damaged.wallet.request({ method: "eth_requestAccounts" }) as string[])[0]!, /^0x[0-9a-fA-F]{40}$/);
  const blocked = createTemporaryWallet({ storage: () => { throw new Error("denied"); }, transport: damaged.transport });
  assert.equal(blocked.connected(), false);
  await assert.rejects(blocked.request({ method: "eth_requestAccounts" }), /storage/);
});
