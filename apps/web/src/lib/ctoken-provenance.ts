import { zeroAddress, type AbiEvent, type Address, type PublicClient } from "viem";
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
import { LAUNCHER_CREATED_EVENT, OPENFOUR_LAUNCHER_CREATED_EVENT, scanFactoryLaunchers } from "./launcher-events.ts";
import { launcherLabel } from "./launcher-kind.ts";

/** A confidential token the app may approve and wrap into, with the ERC-20 it must wrap. */
export interface TrustedCToken {
  token: Address;
  name: string;
  symbol: string;
  underlying: Address;
  underlyingSymbol: string;
  /** Where its provenance comes from: the deployment file, or a launcher created by one of the deployed factories. */
  source: { kind: "quote" } | { kind: "share"; launcher: Address; factory: string };
}

export type CTokenCheck = { status: "trusted"; token: TrustedCToken } | { status: "untrusted"; reason: string };

const { openfour, previousDeployments } = DEPLOYMENTS;
const flapV2 = previousDeployments.v2_0_0;
const flapV3 = previousDeployments.v3_0_0;

const KNOWN_QUOTE_TOKENS: ReadonlyArray<{ token: Address; underlying: Address }> = [
  { token: CUSD_ADDRESS, underlying: QUOTE_USD_ADDRESS },
  { token: CWBNB_ADDRESS, underlying: WBNB_ADDRESS },
  ...(flapV3?.confidentialQuoteToken ? [{ token: flapV3.confidentialQuoteToken as Address, underlying: QUOTE_USD_ADDRESS }] : []),
  ...(flapV3?.confidentialWbnbToken ? [{ token: flapV3.confidentialWbnbToken as Address, underlying: WBNB_ADDRESS }] : []),
];

const same = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();

/** A launcher factory from the deployment file, the block it was deployed at, and the event it emits per launcher. */
export interface LauncherFactory {
  name: string;
  address: Address;
  fromBlock: bigint;
  event: AbiEvent;
}

export interface ProvenanceSource {
  factories: ReadonlyArray<LauncherFactory>;
  quoteTokens: ReadonlyArray<{ token: Address; underlying: Address }>;
}

export const DEPLOYED_PROVENANCE: ProvenanceSource = {
  factories: [
    {
      name: "CipherRaise",
      address: LAUNCHER_FACTORY_ADDRESS,
      fromBlock: BigInt(DEPLOYMENTS.cipherraise.blockNumber),
      event: LAUNCHER_CREATED_EVENT,
    },
    ...(flapV3 ? [{
      name: launcherLabel(flapV3.version),
      address: flapV3.launcherFactory as Address,
      fromBlock: BigInt(flapV3.blockNumber),
      event: LAUNCHER_CREATED_EVENT,
    }] : []),
    {
      name: launcherLabel(flapV2.version),
      address: flapV2.launcherFactory as Address,
      fromBlock: BigInt(flapV2.blockNumber),
      event: LAUNCHER_CREATED_EVENT,
    },
    // Existing shares remain redeemable even when the signer no longer supports new launches.
    ...[openfour, ...Object.values(openfour.previousFactories)].map(record => ({
      name: launcherLabel(record.version),
      address: record.launcherFactory as Address,
      fromBlock: BigInt(record.blockNumber),
      event: OPENFOUR_LAUNCHER_CREATED_EVENT,
    })),
  ],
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

async function extendShareIndex(client: PublicClient, factory: LauncherFactory, prev?: ShareIndex): Promise<ShareIndex> {
  const scan = await scanFactoryLaunchers(client, factory.address, prev ? prev.scannedTo + 1n : factory.fromBlock, factory.event);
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

async function launcherFromFactory(client: PublicClient, factory: LauncherFactory, share: Address): Promise<Address | undefined> {
  let byKey = shareIndexCache.get(client);
  if (!byKey) shareIndexCache.set(client, (byKey = new Map()));
  const key = `${factory.address.toLowerCase()}:${factory.fromBlock}`;
  const cached = byKey.get(key);
  let prev: ShareIndex | undefined;
  if (cached) {
    prev = await cached.catch(() => undefined);
    const hit = prev?.shares.get(share.toLowerCase());
    if (hit) return hit;
  }
  const next = extendShareIndex(client, factory, prev);
  byKey.set(key, next);
  next.catch(() => {
    if (byKey.get(key) === next) byKey.delete(key);
  });
  return (await next).shares.get(share.toLowerCase());
}

/** Finds the launcher that deployed `share` in any factory. Throws only if no factory has it and one could not be read. */
async function launcherForShare(
  client: PublicClient,
  source: ProvenanceSource,
  share: Address,
): Promise<{ launcher: Address; factory: string } | undefined> {
  const results = await Promise.allSettled(source.factories.map((f) => launcherFromFactory(client, f, share)));
  for (const [i, r] of results.entries()) {
    if (r.status === "fulfilled" && r.value) return { launcher: r.value, factory: source.factories[i].name };
  }
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
  return undefined;
}

/**
 * Accepts `candidate` only if it is a quote token named in the deployment file, or the share token of a launcher
 * created by a factory in the deployment file (CipherRaise or OpenFour), and its `underlying()` is the ERC-20 that origin implies. Anything else, including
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
    let found: { launcher: Address; factory: string } | undefined;
    try {
      found = await launcherForShare(client, source, candidate);
    } catch {
      return { status: "untrusted", reason: "Could not read the launcher factories' raises from BSC Testnet. Try again shortly." };
    }
    if (!found) {
      return {
        status: "untrusted",
        reason:
          "This address is not a CipherRaise quote token or the cTOKEN of a raise launched by the CipherRaise or OpenFour launcher factory.",
      };
    }
    const { launcher } = found;
    try {
      expected = await client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "launchedToken" });
    } catch {
      return { status: "untrusted", reason: "Could not read the launched token of this raise. Try again shortly." };
    }
    origin = { kind: "share", launcher, factory: found.factory };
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
