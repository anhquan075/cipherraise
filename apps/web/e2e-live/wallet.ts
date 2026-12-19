// An EIP-1193 wallet for headless Chromium. The page sees window.ethereum; every call goes to this Node side, which
// signs with a viem account and forwards reads to the BSC Testnet RPC. It is for throwaway test keys on chain 97 only.
import type { Page } from "@playwright/test";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export const RPC = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
/** The testnet RPC sometimes quotes a zero fee; a floor keeps transactions from stalling (as the keeper does). */
export const GAS_PRICE_FLOOR = 200_000_000n;

export const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC) });

export async function gasPrice(): Promise<bigint> {
  const quoted = await publicClient.getGasPrice();
  return quoted > GAS_PRICE_FLOOR ? quoted : GAS_PRICE_FLOOR;
}

/** Every wallet call, its parameters and its result, as text, so a test can search the wallet channel too. */
export type WalletSink = (line: string) => void;

export async function installWallet(page: Page, key: Hex, sink: WalletSink = () => {}) {
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(RPC) });
  let connected = false;

  await page.exposeFunction("__walletRequest", async (method: string, params: unknown[] = []) => {
    const result = await handle(method, params);
    sink(JSON.stringify({ method, params, result }, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
    return result;
  });

  const handle = async (method: string, params: unknown[]): Promise<unknown> => {
    switch (method) {
      case "eth_requestAccounts":
        connected = true;
        return [account.address];
      case "eth_accounts":
        return connected ? [account.address] : [];
      case "eth_chainId":
        return `0x${bscTestnet.id.toString(16)}`;
      case "net_version":
        return String(bscTestnet.id);
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain":
        return null;
      case "wallet_getPermissions":
      case "wallet_requestPermissions":
        return connected ? [{ parentCapability: "eth_accounts" }] : [];
      case "eth_signTypedData_v4": {
        const typed = JSON.parse(params[1] as string) as {
          domain: Record<string, unknown>;
          types: Record<string, unknown>;
          primaryType: string;
          message: Record<string, unknown>;
        };
        const { EIP712Domain: _omit, ...types } = typed.types as Record<string, never>;
        return account.signTypedData({ domain: typed.domain, types, primaryType: typed.primaryType, message: typed.message } as never);
      }
      case "personal_sign":
        return account.signMessage({ message: { raw: params[0] as Hex } });
      case "eth_sendTransaction": {
        const tx = params[0] as { to?: Hex; data?: Hex; value?: Hex; gas?: Hex };
        return wallet.sendTransaction({
          to: tx.to,
          data: tx.data,
          value: tx.value ? BigInt(tx.value) : undefined,
          gas: tx.gas ? BigInt(tx.gas) : undefined,
          gasPrice: await gasPrice(),
        } as never);
      }
      default:
        return publicClient.request({ method, params } as never);
    }
  };

  await page.addInitScript(() => {
    const call = (window as unknown as { __walletRequest: (m: string, p?: unknown[]) => Promise<unknown> }).__walletRequest;
    const listeners = new Map<string, Set<(...a: unknown[]) => void>>();
    (window as unknown as { ethereum: unknown }).ethereum = {
      isMetaMask: true,
      request: ({ method, params }: { method: string; params?: unknown[] }) => call(method, params ?? []),
      on: (event: string, fn: (...a: unknown[]) => void) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(fn);
      },
      removeListener: (event: string, fn: (...a: unknown[]) => void) => listeners.get(event)?.delete(fn),
    };
  });

  return account;
}
