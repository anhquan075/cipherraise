import type { ZamaSDK } from "@zama-fhe/sdk";
import { parseAbi, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { BSC_TESTNET_RPC } from "./contracts.ts";
import { getRpcMode } from "./nym-transport.ts";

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

let preloadPromise: Promise<void> | null = null;

/**
 * Warms up Zama SDK browser chunks when idle.
 * Strictly a no-op when Nym Mixnet mode is active so no background requests fire.
 */
export function preloadZamaSdk(): Promise<void> {
  if (getRpcMode() === "nym") return Promise.resolve();
  preloadPromise ??= Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
  ])
    .then(() => undefined)
    .catch(() => {
      preloadPromise = null;
    });
  return preloadPromise;
}

type EncryptCall = {
  publicClient: PublicClient;
  walletClient: WalletClient;
  /** The contract that reads the input. Zama refuses it anywhere else, and from any other wallet. */
  contractAddress: Address;
  userAddress: Address;
  onProgress?: (stage: string) => void;
};

export const encryptUint64Value = ({ valueUnits6, ...call }: EncryptCall & { valueUnits6: bigint }) =>
  encryptValue(call, { value: valueUnits6, type: "euint64" });

/** A wallet's highest price level on a raise with hidden price limits. */
export const encryptPriceLevel = ({ level, ...call }: EncryptCall & { level: number }) =>
  encryptValue(call, { value: BigInt(level), type: "euint8" });

async function encryptValue(
  { publicClient, walletClient, contractAddress, userAddress, onProgress }: EncryptCall,
  input: { value: bigint; type: "euint8" | "euint64" },
) {
  onProgress?.("Preparing Zama FHE coprocessor keys in browser worker...");
  const sdk = await buildSdk(publicClient, walletClient);
  onProgress?.("Generating zero-knowledge proof for the encrypted value...");
  const encrypted = await sdk.encrypt({
    values: [input],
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
  const { handle, ...rest } = params;
  const { clearValues, decryptionProof } = await decryptPublicHandlesWithRetry({ ...rest, handles: [handle] });
  return { clearValue: clearValues[0], decryptionProof };
}

/** Opens several public handles under one proof. The contract checks it against the same handles in the same order. */
export async function decryptPublicHandlesWithRetry(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  handles: Hex[];
  label: string;
  onAttempt?: (attempt: number, max: number, detail?: string) => void;
}): Promise<{ clearValues: bigint[]; decryptionProof: Hex }> {
  const { publicClient, walletClient, handles, label, onAttempt } = params;
  const { isEncryptedValueZero } = await import("@zama-fhe/sdk");
  if (handles.some(isEncryptedValueZero)) {
    throw new Error(`${label} handle is uninitialized zero`);
  }
  const sdk = await buildSdk(publicClient, walletClient);
  const max = 14;
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      onAttempt?.(attempt, max);
      const res = await sdk.decryption.decryptPublicValues(handles);
      const clearValues = handles.map((handle) => {
        const clearRaw = res.clearValues[handle];
        if (clearRaw === undefined) throw new Error(`Missing decrypted value for handle ${handle}`);
        return BigInt(clearRaw);
      });
      return { clearValues, decryptionProof: res.decryptionProof };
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
