import type { ZamaSDK } from "@zama-fhe/sdk";
import { parseAbi, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { BSC_TESTNET_RPC } from "./contracts";
import { getRpcMode } from "./nym-transport";

let cachedKey = "";
let cachedSdk: ZamaSDK | null = null;

async function buildSdk(publicClient: PublicClient, walletClient?: WalletClient): Promise<ZamaSDK> {
  const [{ ZamaSDK, bscTestnet, indexedDBStorage }, { createConfig }, { web }] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
  ]);
  const mode = getRpcMode();
  const acct = walletClient?.account?.address ?? "readonly";
  const nextKey = `${mode}:${BSC_TESTNET_RPC}:${acct}`;
  if (cachedSdk && cachedKey === nextKey) {
    return cachedSdk;
  }
  if (cachedSdk) {
    cachedSdk.terminate();
  }
  const sdk = new ZamaSDK(
    createConfig({
      chains: [bscTestnet],
      publicClient,
      walletClient: walletClient as never,
      relayers: {
        [bscTestnet.id]: web({
          // In Nym mode keep encryption on the main thread so Blob workers cannot bypass routedFetch.
          offloadEncrypt: mode === "nym" ? false : "auto",
        }),
      },
      storage: indexedDBStorage,
    })
  );
  cachedSdk = sdk;
  cachedKey = nextKey;
  return sdk;
}

export async function encryptUint64Value(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  contractAddress: Address;
  userAddress: Address;
  valueUnits6: bigint;
  onProgress?: (stage: string) => void;
}) {
  const { publicClient, walletClient, contractAddress, userAddress, valueUnits6, onProgress } = params;
  onProgress?.("Preparing Zama FHE coprocessor keys in browser worker...");
  const sdk = await buildSdk(publicClient, walletClient);
  onProgress?.("Generating zero-knowledge proof for encrypted uint64...");
  const encrypted = await sdk.encrypt({
    values: [{ value: valueUnits6, type: "euint64" }],
    contractAddress,
    userAddress,
  });
  return {
    encryptedValue: encrypted.encryptedValues[0],
    inputProof: encrypted.inputProof,
  };
}

export async function decryptUserHandle(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  handle: Hex;
  contractAddress: Address;
}): Promise<bigint> {
  const values = await decryptUserHandles({ ...params, handles: [params.handle] });
  return values.get(params.handle)!;
}

export type UserDecryptTarget = { handle: Hex; contractAddress: Address };

/**
 * Decrypts several handles for the connected wallet in a single request, so the wallet is asked to sign once
 * rather than once per handle. Pass `handles` with one `contractAddress`, or `targets` when the handles belong to
 * different contracts. Zero handles read as 0 without a request.
 */
export async function decryptUserHandles(
  params: { publicClient: PublicClient; walletClient: WalletClient } & (
    | { handles: Hex[]; contractAddress: Address }
    | { targets: UserDecryptTarget[] }
  )
): Promise<Map<Hex, bigint>> {
  const { publicClient, walletClient } = params;
  const targets =
    "targets" in params
      ? params.targets
      : params.handles.map((handle) => ({ handle, contractAddress: params.contractAddress }));
  const { isEncryptedValueZero } = await import("@zama-fhe/sdk");
  const out = new Map<Hex, bigint>();
  const pending = new Map<Hex, Address>();
  for (const { handle, contractAddress } of targets) {
    if (isEncryptedValueZero(handle)) out.set(handle, 0n);
    else if (!pending.has(handle)) pending.set(handle, contractAddress);
  }
  if (pending.size === 0) return out;

  const sdk = await buildSdk(publicClient, walletClient);
  const values = await sdk.decryption.decryptValues(
    [...pending].map(([encryptedValue, contractAddress]) => ({ encryptedValue, contractAddress }))
  );
  for (const handle of pending.keys()) {
    const value = values[handle];
    if (value == null) throw new Error("Missing decryption result");
    out.set(handle, BigInt(value));
  }
  return out;
}

/** Zama's access-control contract on BSC Testnet, the same address the SDK uses. */
const ZAMA_ACL: Address = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";

type ShareCall = { publicClient: PublicClient; walletClient: WalletClient; launcher: Address; viewer: Address };

/**
 * Lets `viewer` decrypt whatever the connected wallet can decrypt on this raise, until the given time. Zama records it
 * in a public transaction, so both addresses are visible.
 */
export async function shareReading({ publicClient, walletClient, launcher, viewer, until }: ShareCall & { until: Date }): Promise<Hex> {
  const sdk = await buildSdk(publicClient, walletClient);
  return (await sdk.delegations.delegateDecryption({ contractAddress: launcher, delegateAddress: viewer, expirationDate: until })).txHash;
}

/** Ends a share early. The viewer keeps whatever they already read. */
export async function stopSharing({ publicClient, walletClient, launcher, viewer }: ShareCall): Promise<Hex> {
  const sdk = await buildSdk(publicClient, walletClient);
  return (await sdk.delegations.revokeDelegation({ contractAddress: launcher, delegateAddress: viewer })).txHash;
}

/** When the share ends, in seconds. Zero means it was never made, or was stopped. */
export function sharedUntil({ publicClient, launcher, owner, viewer }: {
  publicClient: PublicClient; launcher: Address; owner: Address; viewer: Address;
}): Promise<bigint> {
  return publicClient.readContract({
    address: ZAMA_ACL,
    abi: parseAbi(["function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)"]),
    functionName: "getUserDecryptionDelegationExpirationDate",
    args: [owner, viewer, launcher],
  });
}

/** Decrypts a contribution that `owner` shared with the connected wallet. The viewer signs and pays no gas. */
export async function decryptShared({ publicClient, walletClient, launcher, owner, handle }: {
  publicClient: PublicClient; walletClient: WalletClient; launcher: Address; owner: Address; handle: Hex;
}): Promise<bigint> {
  const sdk = await buildSdk(publicClient, walletClient);
  const values = await sdk.decryption.delegatedDecryptValues([{ encryptedValue: handle, contractAddress: launcher }], owner);
  const value = values[handle];
  if (value == null) throw new Error("Missing decryption result");
  return BigInt(value);
}

export async function decryptPublicHandleWithRetry(params: {
  publicClient: PublicClient;
  /** Needed by the SDK's config even though a public decryption signs nothing: without it the SDK throws on `.account`. */
  walletClient: WalletClient;
  handle: Hex;
  label: string;
  onAttempt?: (attempt: number, max: number, detail?: string) => void;
}): Promise<{ clearValue: bigint; decryptionProof: Hex }> {
  const { publicClient, walletClient, handle, label, onAttempt } = params;
  const { isEncryptedValueZero } = await import("@zama-fhe/sdk");
  if (isEncryptedValueZero(handle)) {
    throw new Error(`${label} handle is uninitialized zero`);
  }
  const sdk = await buildSdk(publicClient, walletClient);
  const max = 14;
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      onAttempt?.(attempt, max);
      const res = await sdk.decryption.decryptPublicValues([handle]);
      const clearRaw = res.clearValues[handle];
      if (clearRaw === undefined) {
        throw new Error(`Missing decrypted value for handle ${handle}`);
      }
      return {
        clearValue: BigInt(clearRaw),
        decryptionProof: res.decryptionProof,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onAttempt?.(attempt, max, msg);
      if (attempt === max) throw err;
      await new Promise((r) => setTimeout(r, 4500));
    }
  }
  throw new Error(`Zama relayer timed out while decrypting ${label}`);
}

export function formatUnits6(units: bigint): string {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const intStr = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${frac ? `${intStr}.${frac}` : intStr}`;
}

export function parseUnits6(input: string): bigint {
  const cleaned = input.trim().replace(/,/g, "");
  if (!cleaned || !/^\d+(\.\d{0,6})?$/.test(cleaned)) {
    throw new Error("Enter a valid non-negative number with up to 6 decimals");
  }
  const [intPart, fracPart = ""] = cleaned.split(".");
  return BigInt(intPart) * 1_000_000n + BigInt(fracPart.padEnd(6, "0"));
}
