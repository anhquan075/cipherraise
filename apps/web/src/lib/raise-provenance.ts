import { getContractAddress, isAddressEqual, type Address, type PublicClient } from "viem";
import { OPENFOUR_FACTORY_ABI } from "./openfour.ts";
import { DEPLOYMENTS, PORTAL_ABI, PORTAL_ADDRESS } from "./contracts.ts";
import { hasSealedClose } from "./contract-version.ts";
import type { LauncherKind } from "./launcher-kind.ts";
import { LIST_FACTORY_ADDRESS, WHITELIST_ADDRESS } from "./member-list.ts";
import { PRICE_FACTORY_ADDRESS } from "./price-limit.ts";

interface KnownAdapter {
  adapter: Address;
  cQuote: Address;
  underlyingToken: Address;
  isNative: boolean;
}

/** A launcher factory CipherRaise deployed, with the quote adapters its launchers may use. */
export interface KnownFactory {
  kind: LauncherKind;
  factory: Address;
  adapters: KnownAdapter[];
  /** From openfour-v1.5.0 the factory records its raises, because a salted address cannot be derived from a nonce. */
  recordsLaunchers?: boolean;
  /** Set when only members of a private list can contribute: the contract that admits them. */
  whitelist?: Address;
}

interface FlapDeployment {
  launcherFactory: string;
  erc20QuoteAdapter: string;
  confidentialQuoteToken: string;
  nativeQuoteAdapter?: string;
  confidentialWbnbToken?: string;
}

const { flap, cipherraise, previousDeployments, openfour } = DEPLOYMENTS;
const QUOTE_USD = flap.quoteUsd as Address;
const WBNB = flap.wbnb as Address;

function flapFactory(d: FlapDeployment): KnownFactory {
  const adapters: KnownAdapter[] = [
    { adapter: d.erc20QuoteAdapter as Address, cQuote: d.confidentialQuoteToken as Address, underlyingToken: QUOTE_USD, isNative: false },
  ];
  if (d.nativeQuoteAdapter && d.confidentialWbnbToken) {
    adapters.push({ adapter: d.nativeQuoteAdapter as Address, cQuote: d.confidentialWbnbToken as Address, underlyingToken: WBNB, isNative: true });
  }
  return { kind: "flap", factory: d.launcherFactory as Address, adapters };
}

/**
 * The current Flap factory first, then the earlier ones whose raises can still be refunded or claimed. The factories
 * for hidden price limits and private lists take the current quote tokens.
 */
export const FLAP_FACTORIES: KnownFactory[] = [
  ...[cipherraise, ...Object.values(previousDeployments)].map(flapFactory),
  ...(PRICE_FACTORY_ADDRESS ? [flapFactory({ ...cipherraise, launcherFactory: PRICE_FACTORY_ADDRESS })] : []),
  { ...flapFactory({ ...cipherraise, launcherFactory: LIST_FACTORY_ADDRESS }), whitelist: WHITELIST_ADDRESS },
];

interface OpenFourDeployment {
  version: string;
  launcherFactory: string;
  wbnbQuoteAdapter?: string;
  confidentialWbnbToken?: string;
}

const LEGACY_OPENFOUR_ADAPTER: KnownAdapter = {
  adapter: (openfour.previousFactories.openfour_v1_3_0?.wbnbQuoteAdapter ?? openfour.wbnbQuoteAdapter) as Address,
  cQuote: (openfour.previousFactories.openfour_v1_3_0?.confidentialWbnbToken ?? previousDeployments.v3_0_0?.confidentialWbnbToken ?? cipherraise.confidentialWbnbToken) as Address,
  underlyingToken: WBNB,
  isNative: false,
};

function openFourFactory(f: OpenFourDeployment): KnownFactory {
  const adapter: KnownAdapter = f.wbnbQuoteAdapter && f.confidentialWbnbToken
    ? { adapter: f.wbnbQuoteAdapter as Address, cQuote: f.confidentialWbnbToken as Address, underlyingToken: WBNB, isNative: false }
    : LEGACY_OPENFOUR_ADAPTER;
  return {
    kind: "openfour",
    factory: f.launcherFactory as Address,
    adapters: [adapter],
    recordsLaunchers: hasSealedClose(f.version),
  };
}

export const OPENFOUR_FACTORIES: KnownFactory[] = [openfour, ...Object.values(openfour.previousFactories)].map(openFourFactory);

/**
 * Before openfour-v1.5.0 the factory deploys its implementation with nonce 1 in its constructor, then one clone per `create`
 * with plain CREATE. Its launchers are therefore exactly the CREATE addresses for nonces 2 up to its current nonce.
 */
export function createdByOpenFourFactory(factory: Address, factoryNonce: number, launcher: Address): boolean {
  for (let nonce = 2; nonce < factoryNonce; nonce++) {
    if (isAddressEqual(getContractAddress({ from: factory, nonce: BigInt(nonce) }), launcher)) return true;
  }
  return false;
}

type ProvenanceClient = Pick<PublicClient, "readContract" | "getTransactionCount">;

/**
 * The CipherRaise factory that created `launcher`, or null when none did. Flap launchers are recorded by the Flap
 * Portal against the factory that made them. The current OpenFour factory records its raises. Earlier ones are
 * checked against their CREATE addresses.
 * Nothing the launcher itself reports is trusted here.
 */
export async function findRaiseFactory(client: ProvenanceClient, launcher: Address): Promise<KnownFactory | null> {
  const record = await client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "getLauncher", args: [launcher] });
  const flapMatch = FLAP_FACTORIES.find((f) => isAddressEqual(f.factory, record.launcherFactory));
  if (flapMatch) return flapMatch;
  const made = await Promise.all(OPENFOUR_FACTORIES.map(async (f) => f.recordsLaunchers
    ? client.readContract({ address: f.factory, abi: OPENFOUR_FACTORY_ABI, functionName: "isLauncher", args: [launcher] })
    : createdByOpenFourFactory(f.factory, await client.getTransactionCount({ address: f.factory }), launcher)));
  return OPENFOUR_FACTORIES.find((_, i) => made[i]) ?? null;
}

export const UNKNOWN_FACTORY = "No CipherRaise launcher factory created this contract.";

export interface RaiseQuote {
  kind: LauncherKind;
  quoteAdapter: Address;
  cQuote: Address;
  underlyingToken: Address;
  isNative: boolean;
}

/** Why the raise must not be offered write controls, or null when its factory and quote setup are all known. */
export function raiseProvenanceProblem(factory: KnownFactory | null, quote: RaiseQuote): string | null {
  if (!factory) return UNKNOWN_FACTORY;
  if (factory.kind !== quote.kind) return "This contract reports a different launcher type than the factory that created it.";
  const adapter = factory.adapters.find((a) => isAddressEqual(a.adapter, quote.quoteAdapter));
  if (!adapter) return "This raise uses a quote adapter CipherRaise did not deploy.";
  if (!isAddressEqual(adapter.cQuote, quote.cQuote)) return "This raise's confidential quote token does not match its adapter.";
  if (!isAddressEqual(adapter.underlyingToken, quote.underlyingToken) || adapter.isNative !== quote.isNative) {
    return "This raise's payment token does not match its adapter.";
  }
  return null;
}
