import { encodeAbiParameters, parseAbiParameters, parseUnits, zeroAddress, type Address, type Hex } from "viem";
import {
  ERC20_ADAPTER_ADDRESS, LAUNCHER_FACTORY_ADDRESS, NATIVE_ADAPTER_ADDRESS,
  PORTAL_ABI, PORTAL_ADDRESS, VAULT_FACTORY_ADDRESS,
} from "./contracts.ts";
import {
  OPENFOUR_FACTORY_ABI, OPENFOUR_FACTORY_ADDRESS, OPENFOUR_QUOTE_ADAPTER_ADDRESS, OPENFOUR_TEMPLATE, SEALED_PRESET_ID,
  blobsHash, sealedBlobs,
} from "./openfour.ts";

export const FLAP_PRESETS = {
  cUSD: { quoteAdapter: ERC20_ADAPTER_ADDRESS, minRaise: "2000", hardCap: "3000", walletCap: "1500" },
  cWBNB: { quoteAdapter: NATIVE_ADAPTER_ADDRESS, minRaise: "3.5", hardCap: "10", walletCap: "5" },
};

export const OF_PRESETS = [
  { label: "Micro", minRaise: "0.002", hardCap: "0.01", walletCap: "0.004" },
  { label: "Standard", minRaise: "0.01", hardCap: "0.05", walletCap: "0.02" },
  { label: "Large", minRaise: "0.05", hardCap: "0.2", walletCap: "0.08" },
] as const;

/** A crowd of three by default: with one or two wallets, a published total gives their amounts away. */
const defaults = { saleDuration: "300", auditor: zeroAddress, creatorBps: "0", vestingDuration: "0", minContributors: "3" };
export const FLAP_DEFAULTS = {
  ...defaults, ...FLAP_PRESETS.cUSD, name: "CipherRaiseToken", symbol: "CIPHER",
  meta: "ipfs://cipherraise-raise", salt: "", vaultFactory: VAULT_FACTORY_ADDRESS,
};
export const OF_DEFAULTS = {
  ...defaults, ...OF_PRESETS[0], name: "CipherRaise OpenFour", symbol: "CROF",
};

function terms(form: Record<string, string>) {
  return {
    name: form.name.trim(),
    symbol: form.symbol.trim(),
    minRaise: parseUnits(form.minRaise.trim(), 6),
    hardCap: parseUnits(form.hardCap.trim(), 6),
    walletCap: parseUnits(form.walletCap.trim(), 6),
    saleDuration: Number(form.saleDuration),
    auditor: (form.auditor.trim() || zeroAddress) as Address,
    creatorBps: Number(form.creatorBps),
    vestingDuration: Number(form.vestingDuration),
    minContributors: Number((form.minContributors ?? "0").trim() || "0"),
  };
}

/** `RaiseConfig` in ConfidentialCrowdLauncher.sol. The live-run scripts import it; scripts/raise-config.test.ts compares the two. */
export const FLAP_RAISE_CONFIG = parseAbiParameters(
  "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration, uint16 minContributors)",
);

/** `WhitelistRaiseConfig` in WhitelistCrowdLauncherFactory.sol: the same terms, then the fingerprint of the private list. */
export const LISTED_RAISE_CONFIG = [{
  type: "tuple", components: [...FLAP_RAISE_CONFIG[0].components, { name: "whitelistRoot", type: "uint256" }],
}] as const;

/**
 * Every Flap factory takes the same terms. `factory` decides whether wallets also set a hidden highest price. The factory for
 * private lists also takes `listRoot`, the fingerprint of the list.
 */
export function flapRequest(form: Record<string, string>, account: Address, fee: bigint, factory = LAUNCHER_FACTORY_ADDRESS, listRoot?: bigint) {
  const config = {
    ...terms(form),
    meta: form.meta.trim(),
    salt: form.salt.trim() as Hex,
    quoteAdapter: form.quoteAdapter.trim() as Address,
    vaultFactory: (form.vaultFactory.trim() || zeroAddress) as Address,
  };
  const data = listRoot === undefined ? encodeAbiParameters(FLAP_RAISE_CONFIG, [config])
    : encodeAbiParameters(LISTED_RAISE_CONFIG, [{ ...config, whitelistRoot: listRoot }]);
  return {
    account, address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "newLauncher",
    args: [factory, data], value: fee, gas: 1_900_000n,
  } as const;
}

export function openFourRequest(form: Record<string, string>, account: Address) {
  const { tokenUri, ...preset } = OPENFOUR_TEMPLATE;
  return {
    account, address: OPENFOUR_FACTORY_ADDRESS, abi: OPENFOUR_FACTORY_ABI, functionName: "create",
    args: [{ ...terms(form), ...preset, meta: tokenUri, quoteAdapter: OPENFOUR_QUOTE_ADAPTER_ADDRESS }],
    gas: 3_000_000n,
  } as const;
}

/**
 * The same raise with our two modules. `launcher` is `predictLauncher(account, salt)`: the modules answer only to that
 * address, so the raise has to be created there.
 */
export function sealedOpenFourRequest(form: Record<string, string>, account: Address, salt: Hex, launcher: Address) {
  const { args: [config], ...request } = openFourRequest(form, account);
  const paramsHash = blobsHash(sealedBlobs(launcher, OPENFOUR_FACTORY_ADDRESS));
  return {
    ...request, functionName: "createDeterministic",
    args: [{ ...config, presetId: SEALED_PRESET_ID, paramsHash }, salt],
  } as const;
}
