// The "Get test BNB" button. GET says whether the faucet can pay; POST { address } sends one wallet its test BNB, once.
// A cookie also stops the same browser claiming for a second wallet. It holds no identity, and no IP address is kept.
// The contract enforces the limits (contracts/src/testnet/GasFaucet.sol). FAUCET_PRIVATE_KEY is set on Vercel only, for
// a wallet that can do nothing but ask that contract to pay out. This file has no imports from src, so Vercel can build it alone.
import { createPublicClient, createWalletClient, http, isAddress, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export const FAUCET_ADDRESS: Address = "0x3cd77155c1c6fbbd140316c167cce0009f7d38c6";
const RPC = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const GAS_PRICE_FLOOR = 200_000_000n;
const ABI = parseAbi([
  "function drip(address to)", "function operator() view returns (address)", "function AMOUNT() view returns (uint256)",
  "error NotAllowed()", "error AlreadyClaimed()", "error HasEnough()", "error DailyLimit()", "error SendFailed()",
]);
const REASONS: Record<string, string> = { AlreadyClaimed: "claimed", HasEnough: "enough", DailyLimit: "limit", SendFailed: "empty" };

export const CLAIMED_COOKIE = "cr_gas=1; Path=/api/faucet; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict";
export const hasClaimed = (cookies: string | undefined) => (cookies ?? "").split(/;\s*/).includes("cr_gas=1");

export interface FaucetChain {
  ready(): Promise<boolean>;
  drip(to: Address): Promise<Hex>;
}

function revertName(err: unknown) {
  for (let e = err as { cause?: unknown; data?: { errorName?: string } } | undefined; e; e = e.cause as typeof e) {
    if (e.data?.errorName) return e.data.errorName;
  }
}

/** Status and body for a request. `chain` is null while no key is set; `used` is true for a browser that has claimed. */
export async function answer(method: string | undefined, body: unknown, chain: FaucetChain | null, used = false): Promise<[number, object]> {
  if (method === "GET") return [200, { open: chain ? await chain.ready().catch(() => false) : false, used }];
  if (method !== "POST") return [405, { error: "method" }];
  if (!chain) return [503, { error: "off" }];
  const address = (body as { address?: unknown } | null | undefined)?.address;
  if (typeof address !== "string" || !isAddress(address) || address === zeroAddress) return [400, { error: "address" }];
  if (used) return [409, { error: "visitor" }];
  try {
    return [200, { hash: await chain.drip(address) }];
  } catch (err) {
    const reason = REASONS[revertName(err) ?? ""];
    return reason ? [409, { error: reason }] : [503, { error: "busy" }];
  }
}

function connect(): FaucetChain | null {
  // Wallets export keys with or without 0x.
  const key = process.env.FAUCET_PRIVATE_KEY?.trim().replace(/^0x/, "");
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) return null;
  const transport = http(RPC);
  const account = privateKeyToAccount(`0x${key}`);
  const client = createPublicClient({ chain: bscTestnet, transport });
  const wallet = createWalletClient({ account, chain: bscTestnet, transport });
  const faucet = { address: FAUCET_ADDRESS, abi: ABI } as const;
  return {
    async ready() {
      const [operator, amount, funds, gas] = await Promise.all([
        client.readContract({ ...faucet, functionName: "operator" }), client.readContract({ ...faucet, functionName: "AMOUNT" }),
        client.getBalance({ address: FAUCET_ADDRESS }), client.getBalance({ address: account.address }),
      ]);
      return operator === account.address && funds >= amount && gas >= 200_000n * GAS_PRICE_FLOOR;
    },
    async drip(to) {
      const quoted = await client.getGasPrice();
      const { request } = await client.simulateContract({
        ...faucet, account, functionName: "drip", args: [to], gas: 200_000n, gasPrice: quoted > GAS_PRICE_FLOOR ? quoted : GAS_PRICE_FLOOR,
      });
      const hash = await wallet.writeContract(request);
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 8_000 });
      if (receipt.status !== "success") throw new Error("reverted");
      return hash;
    },
  };
}

export default async function handler(
  req: { method?: string; body?: unknown; headers: { cookie?: string } },
  res: { setHeader(k: string, v: string): void; status(code: number): { json(body: unknown): void } },
) {
  const [status, body] = await answer(req.method, req.body, connect(), hasClaimed(req.headers.cookie));
  res.setHeader("cache-control", "no-store");
  if ("hash" in body) res.setHeader("set-cookie", CLAIMED_COOKIE);
  res.status(status).json(body);
}
