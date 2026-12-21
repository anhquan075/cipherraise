import { zeroAddress, type Address, type PublicClient } from "viem";
import {
  CQUOTE_ABI,
  CUSD_ADDRESS,
  CWBNB_ADDRESS,
  DEPLOYMENTS,
  ERC20_ABI,
  LAUNCHER_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  QUOTE_USD_ADDRESS,
  WBNB_ADDRESS,
} from "./contracts.ts";
import { scanFactoryLaunchers } from "./launcher-events.ts";

/** A confidential token the app may approve and wrap into, with the ERC-20 it must wrap. */
export interface TrustedCToken {
  token: Address;
  name: string;
  symbol: string;
  underlying: Address;
  underlyingSymbol: string;
  /** Where its provenance comes from: the deployment file, or a launcher created by the CipherRaise factory. */
  source: { kind: "quote" } | { kind: "share"; launcher: Address };
}

export type CTokenCheck = { status: "trusted"; token: TrustedCToken } | { status: "untrusted"; reason: string };

const KNOWN_QUOTE_TOKENS: ReadonlyArray<{ token: Address; underlying: Address }> = [
  { token: CUSD_ADDRESS, underlying: QUOTE_USD_ADDRESS },
  { token: CWBNB_ADDRESS, underlying: WBNB_ADDRESS },
];

const same = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();

export interface ProvenanceSource {
  factory: Address;
  fromBlock: bigint;
  quoteTokens: ReadonlyArray<{ token: Address; underlying: Address }>;
}

export const DEPLOYED_PROVENANCE: ProvenanceSource = {
  factory: LAUNCHER_FACTORY_ADDRESS,
  fromBlock: BigInt(DEPLOYMENTS.cipherraise.blockNumber),
  quoteTokens: KNOWN_QUOTE_TOKENS,
};

interface ShareIndex {
  /** Share token (lowercase) to the launcher that deployed it. */
  shares: Map<string, Address>;
  /** Factory launchers that had not launched yet when last read, so they have no share token. */
  pending: Address[];
  scannedTo: bigint;
}

/** One index per client and factory. A miss extends it with newer raises and raises that launched since. */
const shareIndexCache = new WeakMap<PublicClient, Map<string, Promise<ShareIndex>>>();

async function extendShareIndex(client: PublicClient, source: ProvenanceSource, prev?: ShareIndex): Promise<ShareIndex> {
  const scan = await scanFactoryLaunchers(client, source.factory, prev ? prev.scannedTo + 1n : source.fromBlock);
  const toRead = [...(prev?.pending ?? []), ...scan.launchers];
  const shares = await Promise.all(
    toRead.map((launcher) => client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "shareToken" })),
  );
  const index: ShareIndex = { shares: new Map(prev?.shares), pending: [], scannedTo: scan.scannedTo };
  shares.forEach((share, i) => {
    if (same(share, zeroAddress)) index.pending.push(toRead[i]);
    else index.shares.set(share.toLowerCase(), toRead[i]);
  });
  return index;
}

async function launcherForShare(client: PublicClient, source: ProvenanceSource, share: Address): Promise<Address | undefined> {
  let byKey = shareIndexCache.get(client);
  if (!byKey) shareIndexCache.set(client, (byKey = new Map()));
  const key = `${source.factory.toLowerCase()}:${source.fromBlock}`;
  const cached = byKey.get(key);
  let prev: ShareIndex | undefined;
  if (cached) {
    prev = await cached.catch(() => undefined);
    const hit = prev?.shares.get(share.toLowerCase());
    if (hit) return hit;
  }
  const next = extendShareIndex(client, source, prev);
  byKey.set(key, next);
  next.catch(() => {
    if (byKey.get(key) === next) byKey.delete(key);
  });
  return (await next).shares.get(share.toLowerCase());
}

/**
 * Accepts `candidate` only if it is a quote token named in the deployment file, or the share token of a launcher
 * the CipherRaise factory created, and its `underlying()` is the ERC-20 that origin implies. Anything else, including
 * a lookup that cannot finish, is refused, so callers never build approve or wrap transactions from an unknown contract.
 */
export async function checkCToken(
  client: PublicClient,
  candidate: Address,
  source: ProvenanceSource = DEPLOYED_PROVENANCE,
): Promise<CTokenCheck> {
  let expected: Address;
  let origin: TrustedCToken["source"];
  const quote = source.quoteTokens.find((q) => same(q.token, candidate));
  if (quote) {
    expected = quote.underlying;
    origin = { kind: "quote" };
  } else {
    let launcher: Address | undefined;
    try {
      launcher = await launcherForShare(client, source, candidate);
    } catch {
      return { status: "untrusted", reason: "Could not read the CipherRaise factory's raises from BSC Testnet. Try again shortly." };
    }
    if (!launcher) {
      return {
        status: "untrusted",
        reason: "This address is not a CipherRaise quote token or the cTOKEN of a raise launched by the CipherRaise factory.",
      };
    }
    try {
      expected = await client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "launchedToken" });
    } catch {
      return { status: "untrusted", reason: "Could not read the launched token of this raise. Try again shortly." };
    }
    origin = { kind: "share", launcher };
  }

  try {
    const [underlying, name, symbol] = await Promise.all([
      client.readContract({ address: candidate, abi: CQUOTE_ABI, functionName: "underlying" }),
      client.readContract({ address: candidate, abi: CQUOTE_ABI, functionName: "name" }),
      client.readContract({ address: candidate, abi: CQUOTE_ABI, functionName: "symbol" }),
    ]);
    if (same(expected, zeroAddress) || !same(underlying, expected)) {
      return { status: "untrusted", reason: "This cTOKEN wraps a different token than its raise launched." };
    }
    const underlyingSymbol = await client.readContract({ address: underlying, abi: ERC20_ABI, functionName: "symbol" });
    return {
      status: "trusted",
      token: { token: candidate, name, symbol, underlying, underlyingSymbol, source: origin },
    };
  } catch {
    return { status: "untrusted", reason: "Could not read this cTOKEN's name, symbol and wrapped token. Try again shortly." };
  }
}
