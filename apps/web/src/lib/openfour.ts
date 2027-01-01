import { encodeAbiParameters, keccak256, parseAbi, parseAbiParameters, type Address, type Hex } from "viem";
import deploymentsJson from "../data/bsc-testnet.json" with { type: "json" };
import template from "../data/openfour-template.json" with { type: "json" };

/**
 * The Four.meme path. The OpenFour contracts are OUR OWN FORK on BSC Testnet (see scripts/openfour-fork-deploy.md), not
 * OpenFour's production deployment, and the signature `launch` needs comes from the fork's `Core.signer`.
 */
const of = deploymentsJson.openfour;

export const OPENFOUR_CORE_ADDRESS = of.core as Address;
export const OPENFOUR_FACTORY_ADDRESS = of.launcherFactory as Address;
const SIGNABLE_FACTORIES = [
  of,
  of.previousFactories.openfour_v1_4_0,
  of.previousFactories.openfour_v1_3_0,
  of.previousFactories.openfour_v1_2_0,
  of.previousFactories.openfour_v1_1_0,
].filter(Boolean);
export const OPENFOUR_QUOTE_ADAPTER_ADDRESS = of.wbnbQuoteAdapter as Address;

/** New raises pin the six preset blobs on chain. Older factories permitted a zero commitment. */
export const OPENFOUR_TEMPLATE = {
  presetId: BigInt(template.presetId),
  maxSupply: BigInt(template.maxSupply),
  saleAmount: BigInt(template.saleAmount),
  tokenUri: template.tokenUri,
  paramsHash: template.paramsHash as Hex,
};

/** Bonding V1 with our trade and custom-data modules in it, registered on our fork. */
export const SEALED_PRESET_ID = BigInt(of.sealedPreset.presetId);

/** The two modules that preset uses, and the validator that checks they name the same raise. */
export const OPENFOUR_MODULES = [
  ["Buy rule module", of.nativeModules.tradeModuleImpl as Address],
  ["Record module", of.nativeModules.customDataImpl as Address],
  ["Launch check", of.sealedPreset.validator as Address],
] as const;

export interface Blobs {
  tokenParams: Hex;
  vaultParams: Hex;
  curveParams: Hex;
  tradeParams: Hex;
  migrateParams: Hex;
  customDataParams: Hex;
}

/** The settings our two modules need. They name the launcher, so its address must be known before the raise is created. */
export const sealedBlobs = (launcher: Address, factory: Address): Blobs => ({
  tokenParams: "0x",
  vaultParams: "0x",
  curveParams: "0x",
  tradeParams: encodeAbiParameters(parseAbiParameters("address"), [launcher]),
  migrateParams: "0x",
  customDataParams: encodeAbiParameters(parseAbiParameters("address, address"), [launcher, factory]),
});

/** The commitment `OpenFourCrowdLauncher` stores at creation and checks again at launch. */
export const blobsHash = (b: Blobs): Hex =>
  keccak256(
    encodeAbiParameters(parseAbiParameters("bytes, bytes, bytes, bytes, bytes, bytes"), [
      b.tokenParams, b.vaultParams, b.curveParams, b.tradeParams, b.migrateParams, b.customDataParams,
    ]),
  );

export const OPENFOUR_FACTORY_ABI = parseAbi([
  "function create((string name, string symbol, string meta, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address auditor, uint16 creatorBps, uint32 vestingDuration, uint256 presetId, uint256 maxSupply, uint256 saleAmount, bytes32 paramsHash, uint16 minContributors) c) returns (address launcher)",
  "function createDeterministic((string name, string symbol, string meta, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address auditor, uint16 creatorBps, uint32 vestingDuration, uint256 presetId, uint256 maxSupply, uint256 saleAmount, bytes32 paramsHash, uint16 minContributors) c, bytes32 salt) returns (address launcher)",
  "function predictLauncher(address creator, bytes32 salt) view returns (address)",
  "function isLauncher(address launcher) view returns (bool)",
  "event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter)",
]);

export const OPENFOUR_LAUNCHER_ABI = parseAbi([
  "function launch(bytes createArgs, bytes signature)",
  "function paramsHash() view returns (bytes32)",
  "function openFourCore() view returns (address)",
  "function reservedTokens() view returns (uint256)",
  "function leftoverUnits() view returns (uint64)",
  "function leftoverWei() view returns (uint256)",
  "function leftoverClaimed(address) view returns (bool)",
  "function claimLeftoverTo(address recipient)",
  "event LeftoverClaimed(address indexed contributor, address indexed recipient)",
  "error CurveNotSoldOut(uint256 bought, uint256 saleAmount)",
  "error NoLeftover()",
]);

/** Gas for `launch`: it creates the token and buys on the curve in one call. Our modules add two more contracts to it. */
export const OPENFOUR_LAUNCH_GAS = 15_000_000n;

/** Which settings a raise committed to. Ours count only if they name this launcher and a factory of ours. */
export function launchPreset(launcher: Address, hash: Hex): "standard" | "cipherraise" | null {
  const committed = hash.toLowerCase();
  if (committed === OPENFOUR_TEMPLATE.paramsHash.toLowerCase()) return "standard";
  return SIGNABLE_FACTORIES.some(f => blobsHash(sealedBlobs(launcher, f.launcherFactory as Address)) === committed) ? "cipherraise" : null;
}

export function templateIssue(version: string, launcher: Address, hash?: Hex): string | null {
  if (!SIGNABLE_FACTORIES.some(record => record.version === version)) {
    return "The signing script does not support this launcher version. Choose a supported raise.";
  }
  if (!hash) return "Could not read the template hash. Select Refresh step to retry.";
  if (!launchPreset(launcher, hash)) {
    return "The template hash does not match. The signing script will refuse this raise. Choose a different raise.";
  }
  return null;
}
