import { createWalletClient, type Address, type Hex, type PrivateKeyAccount, type Transport } from "viem";
import { bscTestnet } from "viem/chains";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
type Request = { method: string; params?: unknown };

const KEY = "cipherraise.temporary-wallet";
const CONNECTED = "cipherraise.temporary-wallet.connected";
const CHAIN = `0x${bscTestnet.id.toString(16)}`;
/** The public RPC sometimes quotes a zero price, which leaves a transaction waiting for good. */
const MIN_GAS_PRICE = 100_000_000n;
/** Reads go to the public RPC. Everything else is answered here or refused. */
const READS = new Set([
  "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_feeHistory", "eth_gasPrice", "eth_getBalance", "eth_getBlockByHash",
  "eth_getBlockByNumber", "eth_getCode", "eth_getLogs", "eth_getStorageAt", "eth_getTransactionByHash", "eth_getTransactionCount",
  "eth_getTransactionReceipt", "eth_maxPriorityFeePerGas",
]);

function refuse(code: number, message: string): never {
  throw Object.assign(new Error(message), { code });
}

/**
 * A wallet for visitors without an extension: an EIP-1193 provider whose key is made and kept in this browser. It works on
 * BSC Testnet only and signs without asking, so it must never hold anything of value.
 */
export function createTemporaryWallet({ storage, transport }: { storage: () => Storage; transport: Transport }) {
  const connected = () => {
    try {
      return storage().getItem(CONNECTED) === "1";
    } catch {
      return false;
    }
  };

  async function account(create: boolean): Promise<PrivateKeyAccount> {
    const { generatePrivateKey, privateKeyToAccount } = await import("viem/accounts");
    let key: string | null;
    try {
      key = storage().getItem(KEY);
      if (!/^0x[0-9a-f]{64}$/.test(key ?? "")) {
        if (!create) refuse(4100, "The temporary wallet is gone from this browser. Connect again to make a new one.");
        key = generatePrivateKey();
        storage().setItem(KEY, key);
      }
      if (create) storage().setItem(CONNECTED, "1");
    } catch (err) {
      if ((err as { code?: number }).code === 4100) throw err;
      throw new Error("This browser blocks storage, so it cannot keep a temporary wallet");
    }
    return privateKeyToAccount(key as Hex);
  }

  async function signer(address: unknown) {
    if (!connected()) refuse(4100, "The temporary wallet is not connected.");
    const own = await account(false);
    if (typeof address !== "string" || address.toLowerCase() !== own.address.toLowerCase()) refuse(4100, "That is not the temporary wallet's address.");
    return own;
  }

  async function send(tx: { from?: Address; to?: Address; data?: Hex; value?: Hex; gas?: Hex; chainId?: Hex }) {
    if (tx.chainId && BigInt(tx.chainId) !== BigInt(bscTestnet.id)) refuse(4901, "The temporary wallet works on BSC Testnet only.");
    const client = createWalletClient({ account: await signer(tx.from), chain: bscTestnet, transport });
    const quoted = BigInt(await client.request({ method: "eth_gasPrice" } as never) as Hex);
    return client.sendTransaction({
      to: tx.to,
      data: tx.data,
      value: tx.value ? BigInt(tx.value) : 0n,
      gas: tx.gas ? BigInt(tx.gas) : undefined,
      gasPrice: quoted > MIN_GAS_PRICE ? quoted : MIN_GAS_PRICE,
    });
  }

  async function request({ method, params }: Request): Promise<unknown> {
    const args = (params ?? []) as never[];
    switch (method) {
      case "eth_requestAccounts":
        return [(await account(true)).address];
      case "eth_accounts":
        return connected() ? [(await account(false)).address] : [];
      case "eth_chainId":
        return CHAIN;
      case "wallet_switchEthereumChain":
        if (BigInt((args[0] as { chainId: Hex }).chainId) !== BigInt(bscTestnet.id)) refuse(4902, "The temporary wallet works on BSC Testnet only.");
        return null;
      case "eth_sendTransaction":
        return send(args[0]!);
      case "personal_sign":
        return (await signer(args[1])).signMessage({ message: { raw: args[0]! } });
      case "eth_signTypedData_v4": {
        const { domain, primaryType, message, types: allTypes } = typeof args[1] === "string" ? JSON.parse(args[1]) : args[1]!;
        const { EIP712Domain: _, ...types } = allTypes;
        return (await signer(args[0])).signTypedData({ domain, types, primaryType, message });
      }
    }
    if (!READS.has(method)) refuse(4200, `The temporary wallet does not support ${method}.`);
    return createWalletClient({ chain: bscTestnet, transport }).request({ method, params } as never);
  }

  return {
    request,
    connected,
    /** Keeps the key. Our test BNB is once per person, so a new wallet could not get any. */
    disconnect() {
      try {
        storage().removeItem(CONNECTED);
      } catch { /* Blocked storage never held a connection. */ }
    },
    on() {},
    removeListener() {},
  };
}
