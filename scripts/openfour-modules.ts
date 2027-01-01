// What a raise needs to launch with CipherRaise's own OpenFour modules: the trade module (slot 3), which lets only the
// raise's launcher buy on the curve, and the custom-data module (slot 5), which records where the raise came from.
// scripts/openfour-register-modules.ts puts them in our fork's Registry; scripts/openfour-run.ts uses them with "sealed".
import { keccak256, toHex, type Address, type Hex } from "viem";
import { SEALED_PRESET_ID } from "../apps/web/src/lib/openfour.ts";

export { SEALED_PRESET_ID, blobsHash, sealedBlobs, type Blobs } from "../apps/web/src/lib/openfour.ts";

const entry = <K extends number>(tag: string, kind: K, name: string, description: string) => ({ tag, key: keccak256(toHex(tag)), kind, name, description });

/** `kind` is the Registry's ModuleKind. Each key is the hash of the tag the deployed module reports. */
export const MODULES = {
  trade: entry("module.trade.cipherraise_sealed_v1", 3, "CipherRaiseTradeModule", "Only the linked sealed-raise launcher may buy on the curve"),
  customData: entry("module.data.cipherraise_sealed_v1", 5, "CipherRaiseCustomData", "Links a token to the sealed raise that funded it"),
} as const;
export const MODULE_VERSION = "1.0.0";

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

/** Bonding V1 with our two modules and our validator in it. The original preset is left as it is. */
export const sealedPreset = (bondingV1: Preset, validator: Address): Preset => ({
  ...bondingV1,
  id: SEALED_PRESET_ID,
  name: "CipherRaise sealed raise",
  description: "Bonding V1 with the CipherRaise trade and custom-data modules",
  validator,
  tradeModuleId: MODULES.trade.key,
  customDataId: MODULES.customData.key,
});

/** What the registered preset needs. "taken" means it is not the one we registered, so it must not be overwritten. */
export function presetChange(current: Preset, wanted: Preset, baseValidator: Address): "none" | "validator" | "taken" {
  const plain = (p: Preset) => JSON.stringify(Object.keys(wanted).map((k) => String(p[k as keyof Preset]).toLowerCase()));
  if (plain(current) === plain(wanted)) return "none";
  return plain(current) === plain({ ...wanted, validator: baseValidator }) ? "validator" : "taken";
}

/** Terms of the recorded run, in 6-decimal units: three wallets, all three needed. */
export const SEALED_TERMS = {
  minRaise: 1_000n,
  hardCap: 3_000n,
  walletCap: 1_000n,
  minContributors: 3,
  contribution: { lo: 500n, hi: 950n },
} as const;
