import { parseAbi, zeroAddress, type AbiEvent, type Address, type PublicClient } from "viem";
import {
  CQUOTE_ABI,
  CUSD_ADDRESS,
  CWBNB_ADDRESS,
  DEPLOYMENTS,
  ERC20_ABI,
  LAUNCHER_ABI,
  PORTAL_ABI,
  PORTAL_ADDRESS,
  QUOTE_USD_ADDRESS,
  WBNB_ADDRESS,
} from "./contracts.ts";
import { LAUNCHER_CREATED_EVENT, OPENFOUR_LAUNCHER_CREATED_EVENT, scanFactoryLaunchers } from "./launcher-events.ts";
import { launcherLabel } from "./launcher-kind.ts";
import { LIST_FACTORY_ADDRESS, LIST_FACTORY_BLOCK } from "./member-list.ts";
import { PRICE_FACTORY_ADDRESS, PRICE_FACTORY_BLOCK, PRICE_VERSION } from "./price-limit.ts";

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
const flapV32 = previousDeployments.v3_2_0;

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
  /** The block its successor was deployed at. The app has created no raise on it since, so later blocks are not read. */
  toBlock?: bigint;
  event: AbiEvent;
}

export interface ProvenanceSource {
  factories: ReadonlyArray<LauncherFactory>;
  quoteTokens: ReadonlyArray<{ token: Address; underlying: Address }>;
}

/** One entry per factory, newest first, each read up to the block the next one was deployed at. */
function factories(records: ReadonlyArray<{ version: string; launcherFactory: string; blockNumber: number }>, event: AbiEvent): LauncherFactory[] {
  return [...records].sort((a, b) => b.blockNumber - a.blockNumber).map((record, i, newestFirst) => ({
    name: launcherLabel(record.version),
    address: record.launcherFactory as Address,
    fromBlock: BigInt(record.blockNumber),
    ...(i > 0 && { toBlock: BigInt(newestFirst[i - 1].blockNumber) }),
    event,
  }));
}

export const DEPLOYED_PROVENANCE: ProvenanceSource = {
  factories: [
    ...factories([DEPLOYMENTS.cipherraise, flapV32, flapV3, flapV2], LAUNCHER_CREATED_EVENT),
    ...(PRICE_FACTORY_ADDRESS && PRICE_FACTORY_BLOCK
      ? factories([{ version: PRICE_VERSION, launcherFactory: PRICE_FACTORY_ADDRESS, blockNumber: PRICE_FACTORY_BLOCK }], LAUNCHER_CREATED_EVENT)
      : []),
    ...factories([{ version: `${DEPLOYMENTS.cipherraise.version} private list`, launcherFactory: LIST_FACTORY_ADDRESS, blockNumber: LIST_FACTORY_BLOCK }], LAUNCHER_CREATED_EVENT),
    // Existing shares remain redeemable even when the signer no longer supports new launches.
    ...factories([openfour, ...Object.values(openfour.previousFactories)], OPENFOUR_LAUNCHER_CREATED_EVENT),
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
  const scan = await scanFactoryLaunchers(client, factory.address, prev ? prev.scannedTo + 1n : factory.fromBlock, factory.event, factory.toBlock);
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

const VAULT_LAUNCHER_ABI = parseAbi(["function launcher() view returns (address)"]);

/**
 * Finds the launcher of `share` in a few reads, through the tax vault Flap's Portal records for the token it wraps.
 * The share, its token and the vault only suggest a launcher. It counts when the Portal says one of our factories
 * created it and the launcher itself names `share`. Returns undefined when that cannot be shown, so the caller reads
 * the factories' history instead. Raises without a tax vault, and OpenFour raises, always take that way.
 */
async function launcherFromVault(
  client: PublicClient,
  source: ProvenanceSource,
  share: Address,
): Promise<{ launcher: Address; factory: string } | undefined> {
  try {
    const token = await client.readContract({ address: share, abi: CQUOTE_ABI, functionName: "underlying" });
    const [vault] = await client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "getLaunchVault", args: [token] });
    const launcher = await client.readContract({ address: vault, abi: VAULT_LAUNCHER_ABI, functionName: "launcher" });
    const [record, named] = await Promise.all([
      client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "getLauncher", args: [launcher] }),
      client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "shareToken" }),
    ]);
    const factory = source.factories.find((f) => same(f.address, record.launcherFactory));
    return factory && same(named, share) ? { launcher, factory: factory.name } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Finds the launcher that deployed `share`, answering as soon as one factory has it: the full history of every factory
 * takes many seconds to read. Throws only if no factory has it and one could not be read.
 */
async function launcherForShare(
  client: PublicClient,
  source: ProvenanceSource,
  share: Address,
): Promise<{ launcher: Address; factory: string } | undefined> {
  const scans = source.factories.map((f) => launcherFromFactory(client, f, share));
  const found = scans.map(async (scan, i) => {
    const launcher = await scan;
    if (!launcher) throw new Error("not in this factory");
    return { launcher, factory: source.factories[i].name };
  });
  try {
    return await Promise.any(found);
  } catch {
    // No factory has it. If one could not be read, this throws, since that one might.
    await Promise.all(scans);
    return undefined;
  }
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
      found = await launcherFromVault(client, source, candidate) ?? await launcherForShare(client, source, candidate);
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
