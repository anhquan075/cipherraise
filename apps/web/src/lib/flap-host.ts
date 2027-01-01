import {
  encodeAbiParameters, parseAbi, parseEventLogs, zeroAddress,
  type AbiParameter, type Address, type Hex, type PublicClient, type TransactionReceipt, type WalletClient,
} from "viem";
import { bscTestnet } from "viem/chains";
import manifest from "../../../../flap-ui/launcher/manifest.json" with { type: "json" };
import { LAUNCHER_ABI, LAUNCHER_FACTORY_ADDRESS, PORTAL_ABI, PORTAL_ADDRESS } from "./contracts.ts";
import { classifyError } from "./friendly-error.ts";
import { LAUNCHER_CREATED_EVENT } from "./launcher-events.ts";

/**
 * Stands in for Flap's page, so the package in `flap-ui/launcher` also runs on our site. It follows Flap's guide at
 * https://github.com/flap-sh/flap-vault-component-template/tree/main/examples/launcher-runtime: the package says in its
 * manifest what it reads and sends, and the page does only that.
 */
export type FlapAction = keyof typeof manifest.transactions.actions;
export type FlapReceipt = { status: "success" | "pending" | "reverted" | "unverified"; hash: string; launcherAddress?: string };
type Submission = { kind: "create"; configuration: string; valueWei: string } | { kind: "action"; action: FlapAction; valueWei?: string };

const RECEIPT_WAIT = 90_000;
const CREATE_GAS = 1_800_000n;
/** Calls on encrypted amounts that the public RPC has underestimated. The rest are estimated by the wallet. */
const GAS: Partial<Record<FlapAction, bigint>> = { claim: 3_000_000n, refund: 2_500_000n };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Flap's page throws these names and the package turns them into sentences. */
export function flapError(err: unknown): Error {
  const message = (err as Error | undefined)?.message ?? "";
  if (/^(saltUnavailable|invalidTransaction|receiptUnavailable|connectWallet|wrongChain)$/.test(message)) return new Error(message);
  if ((err as { code?: unknown } | undefined)?.code === -32002) return new Error("walletBusy");
  switch (classifyError(err)) {
    case "rejected": return new Error("walletRejected");
    case "revert": return new Error("simulationFailed");
    default: return new Error("networkUnavailable");
  }
}

/** Reads what the manifest lists. Null for an address our factory did not make a raise at, as on Flap. */
export async function readFlapSnapshot(client: Pick<PublicClient, "readContract">, launcher: Address, account: Address | undefined) {
  const record = await client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "getLauncher", args: [launcher] }).catch(() => null);
  if (!record || !same(record.launcherFactory, LAUNCHER_FACTORY_ADDRESS)) return null;
  const values = await Promise.all(Object.entries(manifest.reads).map(async ([key, read]) => {
    const own = "account" in read;
    if (own && !account) return [key, null] as const;
    const value = await client.readContract({
      address: launcher, functionName: read.functionName, args: own ? [account] : [],
      abi: parseAbi([`function ${read.functionName}(${own ? "address" : ""}) view returns (${read.returns})`]),
    } as never).catch(() => null) as bigint | number | boolean | string | null;
    if (value === null || typeof value === "boolean") return [key, value] as const;
    return [key, value === zeroAddress ? null : String(value).toLowerCase()] as const;
  }));
  return Object.fromEntries(values) as Record<string, string | boolean | null>;
}

function readReceipt(receipt: TransactionReceipt, hash: Hex): FlapReceipt {
  // The wallet can replace a waiting transaction with a different one. That says nothing about ours.
  if (receipt.transactionHash !== hash) return { status: "unverified", hash };
  if (receipt.status !== "success") return { status: "reverted", hash };
  const [created] = parseEventLogs({ abi: [LAUNCHER_CREATED_EVENT], logs: receipt.logs.filter((log) => same(log.address, LAUNCHER_FACTORY_ADDRESS)) });
  return { status: "success", hash, ...(created && { launcherAddress: created.args.launcher }) };
}

interface Parts {
  client: PublicClient;
  wallet: WalletClient;
  account: Address;
  /** The raise on screen. Missing on the creation form. */
  launcher?: Address;
  findSalt: () => Promise<Hex>;
  onSent?: (hash: Hex | null) => void;
}

/** What the package may call once a wallet is connected. */
export function createFlapHost({ client, wallet, account, launcher, findSalt, onSent }: Parts) {
  function callOf(input: Submission) {
    if (input.kind === "create") {
      return {
        address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "newLauncher", args: [LAUNCHER_FACTORY_ADDRESS, input.configuration as Hex],
        value: BigInt(input.valueWei), gas: CREATE_GAS,
      } as const;
    }
    if (!launcher || !Object.hasOwn(manifest.transactions.actions, input.action)) throw new Error("invalidTransaction");
    return { address: launcher, abi: LAUNCHER_ABI, functionName: input.action, gas: GAS[input.action] } as const;
  }

  return {
    quote: async () => String(await client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" })),
    encode: (parameters: readonly unknown[], values: readonly unknown[]) => encodeAbiParameters(parameters as readonly AbiParameter[], values as never),
    findSalt: () => findSalt().catch(() => { throw new Error("saltUnavailable"); }),
    async submit(input: Submission): Promise<FlapReceipt> {
      let hash: Hex;
      try {
        const call = { ...callOf(input), account, chain: bscTestnet } as never;
        await client.simulateContract(call);
        hash = await wallet.writeContract(call);
      } catch (err) {
        throw flapError(err);
      }
      onSent?.(hash);
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: RECEIPT_WAIT }).catch(() => null);
      if (!receipt) return { status: "pending", hash };
      onSent?.(null);
      return readReceipt(receipt, hash);
    },
    async checkReceipt(hash: string): Promise<FlapReceipt> {
      try {
        const answer = readReceipt(await client.getTransactionReceipt({ hash: hash as Hex }), hash as Hex);
        onSent?.(null);
        return answer;
      } catch (err) {
        if ((err as Error).name === "TransactionReceiptNotFoundError") return { status: "pending", hash };
        throw new Error("receiptUnavailable");
      }
    },
  };
}
