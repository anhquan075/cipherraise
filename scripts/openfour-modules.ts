// What a raise needs to launch with CipherRaise's own OpenFour modules: the trade module (slot 3), which lets only the
// raise's launcher buy on the curve, and the custom-data module (slot 5), which records where the raise came from.
// scripts/openfour-register-modules.ts puts them in our fork's Registry; scripts/openfour-run.ts uses them with "sealed".
import { encodeAbiParameters, keccak256, parseAbiParameters, toHex, type Address, type Hex } from "viem";

const entry = <K extends number>(tag: string, kind: K, name: string, description: string) => ({ tag, key: keccak256(toHex(tag)), kind, name, description });

/** `kind` is the Registry's ModuleKind. Each key is the hash of the tag the deployed module reports. */
export const MODULES = {
  trade: entry("module.trade.cipherraise_sealed_v1", 3, "CipherRaiseTradeModule", "Only the linked sealed-raise launcher may buy on the curve"),
  customData: entry("module.data.cipherraise_sealed_v1", 5, "CipherRaiseCustomData", "Links a token to the sealed raise that funded it"),
} as const;
export const MODULE_VERSION = "1.0.0";
export const SEALED_PRESET_ID = 20261222n;

export interface Blobs {
  tokenParams: Hex;
  vaultParams: Hex;
  curveParams: Hex;
  tradeParams: Hex;
  migrateParams: Hex;
  customDataParams: Hex;
}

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

export interface Preset {
  id: bigint;
  name: string;
  description: string;
  version: string;
  active: boolean;
  createEnabled: boolean;
  validator: Address;
  tokenModuleId: Hex;
  vaultModuleId: Hex;
  curveModuleId: Hex;
  tradeModuleId: Hex;
  migrateModuleId: Hex;
  tokenImplId: Hex;
  customDataId: Hex;
  author: Address;
}

/** Bonding V1 with our two modules in it. The original preset is left as it is. */
export const sealedPreset = (bondingV1: Preset): Preset => ({
  ...bondingV1,
  id: SEALED_PRESET_ID,
  name: "CipherRaise sealed raise",
  description: "Bonding V1 with the CipherRaise trade and custom-data modules",
  tradeModuleId: MODULES.trade.key,
  customDataId: MODULES.customData.key,
});

/** Terms of the recorded run, in 6-decimal units: three wallets, all three needed. */
export const SEALED_TERMS = {
  minRaise: 1_000n,
  hardCap: 3_000n,
  walletCap: 1_000n,
  minContributors: 3,
  contribution: { lo: 500n, hi: 950n },
} as const;
