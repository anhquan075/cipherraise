import {
  decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi, parseEther, toFunctionSelector, zeroAddress, zeroHash,
  type AbiParameter, type Hex,
} from "viem";
import {
  ADAPTER_ABI, CQUOTE_ABI, DEPLOYMENTS, ERC20_ABI, ERC20_ADAPTER_ADDRESS, LAUNCHER_ABI, LAUNCHER_FACTORY_ADDRESS, PORTAL_ABI, PRICE_LAUNCHER_ABI, PRIVATE_WHITELIST_ABI, VAULT_ABI,
} from "../src/lib/contracts.ts";
import { LIST_FACTORY_ADDRESS } from "../src/lib/member-list.ts";

/** Made up for these tests. No such contract exists on BSC Testnet. */
export const FACTORY = "0x00000000000000000000000000000000000F4C7E";
export const LAUNCHER = `0x${"3".repeat(40)}` as const;
export const WALLET = `0x${"1".repeat(40)}` as const;

/** One raise from 2,000 to 3,000 USD, told as the chain would answer. Amounts nobody can read are handles, never numbers. */
export interface Chain {
  state: 0 | 1 | 2 | 3 | 4;
  /** The step and the demand that were opened. A demand of zero means no price filled. */
  level: number;
  demand: bigint;
  tried: bigint;
  limited: boolean;
  sent: boolean;
  priced: boolean;
  /** Set for a raise with a private list. */
  list?: { root: bigint; admitted: boolean };
}

export const open: Chain = { state: 0, level: 0, demand: 0n, tried: 3n, limited: false, sent: false, priced: true };

const handle = (digit: string) => `0x${digit.repeat(64)}` as Hex;
const token = `0x${"7".repeat(40)}`;
const now = () => BigInt(Math.floor(Date.now() / 1000));
const abi = [
  ...PRICE_LAUNCHER_ABI.filter((f) => f.name !== "finalize"), ...LAUNCHER_ABI, ...ADAPTER_ABI, ...ERC20_ABI,
  ...PRIVATE_WHITELIST_ABI,
  ...CQUOTE_ABI.filter((f) => f.name === "confidentialBalanceOf"),
  ...VAULT_ABI.filter((f) => ["totalRevenueSynced", "accRevenuePerUnit"].includes(f.name)),
  ...PORTAL_ABI.filter((f) => ["getLauncher", "launcherFactoryMultiplier", "SALT_LOCK_FEE", "newLauncher"].includes(f.name)),
];

function read(chain: Chain, data: Hex): Hex {
  if (data.startsWith(toFunctionSelector("getEthBalance(address)"))) return encodeAbiParameters([{ type: "uint256" }], [parseEther("0.1")]);
  let functionName: string;
  try {
    ({ functionName } = decodeFunctionData({ abi, data }));
  } catch {
    // A read these screens do not depend on, such as the token's name on another contract.
    return "0x";
  }
  const launched = chain.state === 4;
  const settled = chain.state >= 2;
  const values: Record<string, unknown> = {
    version: chain.priced ? "price-v0.1.0" : "v3.3.0", name: "Hidden price demo", symbol: "DEMO", meta: "", description: "{}",
    state: chain.state, minRaise: 2000_000000n, hardCap: 3000_000000n, walletCap: 1500_000000n, creator: WALLET,
    saleDeadline: chain.state === 0 ? now() + 86_400n : now() - 600n, closedAt: now() - 500n, finalizedAt: settled ? now() - 400n : 0n,
    CLOSE_TIMEOUT: 604_800n, ABORT_LAUNCH_DELAY: 86_400n,
    minContributors: 2, minCountedUnit: 250_000000n, contributorCount: chain.tried,
    revealedTotal: chain.demand, clearingLevel: chain.level, poolUnits: 2_714_285714n,
    openedLevel: handle("a"), openedDemand: handle("b"), maxLevel: chain.limited ? handle("c") : zeroHash, hasContributed: chain.sent,
    contributions: chain.sent ? handle("d") : zeroHash, confidentialBalanceOf: handle("e"),
    isNative: false, rate: 10n ** 12n, quoteAdapter: ERC20_ADAPTER_ADDRESS, cQuote: DEPLOYMENTS.cipherraise.confidentialQuoteToken,
    underlyingToken: DEPLOYMENTS.flap.quoteUsd, launchedToken: launched ? token : zeroAddress, launchedPool: launched ? `0x${"8".repeat(40)}` : zeroAddress,
    shareToken: launched ? `0x${"9".repeat(40)}` : zeroAddress, reservedUnits: launched ? 500_000_000_000000n : 0n,
    getLauncher: { launcherFactory: chain.priced ? FACTORY : chain.list ? LIST_FACTORY_ADDRESS : LAUNCHER_FACTORY_ADDRESS },
    rootOf: chain.list?.root ?? 0n, isAdmitted: chain.list?.admitted ?? false, nullifierUsed: false,
  };
  if (functionName === "launcherFactoryMultiplier") return encodeAbiParameters([{ type: "bool" }, { type: "uint16" }], [true, 10_000]);
  const outputs = (abi.find((f) => f.name === functionName) as { outputs: readonly AbiParameter[] }).outputs;
  const empty = outputs[0]?.type === "address" ? zeroAddress : outputs[0]?.type === "bool" ? false : outputs[0]?.type === "string" ? "" : outputs[0]?.type === "bytes32" ? zeroHash : 0n;
  return encodeAbiParameters(outputs, [values[functionName] ?? empty]);
}

/** Whether a call tries out a write. Nothing is mined in these tests, so the chain turns every one down. */
export function refuses({ method, params }: { method: string; params: [{ data?: Hex }] }): boolean {
  if (method !== "eth_call") return false;
  try {
    const { functionName } = decodeFunctionData({ abi, data: params[0].data ?? "0x" });
    return (abi.find((f) => f.name === functionName) as { stateMutability: string }).stateMutability === "nonpayable";
  } catch {
    return false;
  }
}

/** The reply to one JSON-RPC call, or undefined for a call these tests never make. */
export function answer(chain: Chain, { method, params }: { method: string; params: [{ to?: string; data?: Hex }] }): unknown {
  if (method === "eth_call") {
    const { data = "0x", to = "" } = params[0];
    const one = (target: string, call: Hex) => target.toLowerCase() === DEPLOYMENTS.flap.quoteUsd.toLowerCase() && call.startsWith(toFunctionSelector("symbol()"))
      ? encodeAbiParameters([{ type: "string" }], ["USD"]) : read(chain, call);
    if (!data.startsWith(toFunctionSelector("aggregate3((address,bool,bytes)[])"))) return one(to, data);
    const calls = decodeFunctionData({ abi: multicall3Abi, data }).args![0] as readonly { target: string; callData: Hex }[];
    return encodeFunctionResult({
      abi: multicall3Abi, functionName: "aggregate3",
      result: calls.map(({ target, callData }) => {
        const returnData = one(target, callData);
        return { success: returnData !== "0x", returnData };
      }),
    });
  }
  if (method === "eth_getBlockByNumber") return { timestamp: `0x${now().toString(16)}`, number: "0x4", transactions: [] };
  if (method === "eth_blockNumber") return "0x4";
  if (method === "eth_chainId") return "0x61";
  if (method === "eth_getTransactionCount") return "0x2";
  if (method === "eth_getBalance") return "0x16345785d8a0000";
  return undefined;
}
