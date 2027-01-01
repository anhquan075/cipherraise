// Puts CipherRaise's two OpenFour modules, and a preset that uses them, in the Registry of OUR fork on BSC Testnet.
//   PRIVATE_KEY=0x... tsx scripts/openfour-register-modules.ts
// PRIVATE_KEY must be the Registry owner. The modules and the validator are the ones recorded in
// contracts/deployments/bsc-testnet.json. It adds new module keys and a new preset id. The one thing it changes is our
// own preset's validator, from Bonding V1's to ours. That affects tokens created later, not existing ones. If a key or
// the id holds anything else it stops, because writing to an existing key would swap the code behind tokens that use
// it. Run again, it skips what is already there.
// The result is written to both copies of the deployment record.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";
import { MODULES, MODULE_VERSION, SEALED_PRESET_ID, presetChange, sealedPreset, type Preset } from "./openfour-modules.ts";

const here = dirname(fileURLToPath(import.meta.url));
const FILES = ["../contracts/deployments/bsc-testnet.json", "../apps/web/src/data/bsc-testnet.json"].map((f) => resolve(here, f));
const PRESET = "(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author)";
const REGISTRY_ABI = parseAbi([
  "function owner() view returns (address)",
  "function getPresetIds() view returns (uint256[])",
  `function getPreset(uint256) view returns (${PRESET})`,
  "function getModuleImplementation(bytes32) view returns (address)",
  "function upsertModule(bytes32 moduleKey, address implementation, uint8 kind, (bytes32 moduleId, string version, string name, string description, address author, uint16 feeShareBps) metadata, bool active)",
  `function upsertPreset(${PRESET} preset)`,
]);

const VALIDATOR_ABI = parseAbi(["function factory() view returns (address)", "function baseValidator() view returns (address)"]);

async function main(key: Hex) {
  const deployments = JSON.parse(readFileSync(FILES[0], "utf8"));
  const of = deployments.openfour;
  const registry = of.registry as Address;
  const bondingV1 = BigInt(JSON.parse(readFileSync(resolve(here, "../apps/web/src/data/openfour-template.json"), "utf8")).presetId);
  const account = privateKeyToAccount(key);
  const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
  const client = createPublicClient({ chain: bscTestnet, transport, pollingInterval: 1000 });
  const wallet = createWalletClient({ account, chain: bscTestnet, transport });
  if ((await client.getChainId()) !== 97) throw new Error("expected BSC testnet (97)");
  const read = <T>(functionName: string, args: unknown[] = []) =>
    client.readContract({ address: registry, abi: REGISTRY_ABI, functionName, args } as never) as Promise<T>;
  if (getAddress(await read<Address>("owner")) !== account.address) throw new Error("this key does not own the fork Registry");

  const record = (of.sealedPreset ?? { txHashes: {} }) as { txHashes: Record<string, Hex> };
  const send = async (step: string, functionName: string, args: unknown[]) => {
    const request = { address: registry, abi: REGISTRY_ABI, functionName, args, account } as never;
    await client.simulateContract(request);
    const gasPrice = gasPriceWithFloor(await client.getGasPrice());
    const hash = await wallet.writeContract({ ...(request as object), chain: bscTestnet, gasPrice } as never);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${step} reverted (${hash})`);
    record.txHashes[step] = hash;
    console.log(`[tx OK] ${step}: ${hash}`);
  };

  const wanted = { trade: getAddress(of.nativeModules.tradeModuleImpl), customData: getAddress(of.nativeModules.customDataImpl) };
  for (const name of ["trade", "customData"] as const) {
    const m = MODULES[name];
    const current = getAddress(await read<Address>("getModuleImplementation", [m.key]));
    if (current === wanted[name]) {
      console.log(`[skip] ${m.tag} is already registered`);
      continue;
    }
    if (current !== zeroAddress) throw new Error(`${m.tag} already points at ${current}; nothing was changed`);
    const metadata = { moduleId: m.key, version: MODULE_VERSION, name: m.name, description: m.description, author: account.address, feeShareBps: 0 };
    await send(`${name}Module`, "upsertModule", [m.key, wanted[name], m.kind, metadata, true]);
  }

  const base = await read<Preset>("getPreset", [bondingV1]);
  const validator = getAddress(of.nativeModules.presetValidator);
  const [validFactory, validBase] = await Promise.all((["factory", "baseValidator"] as const).map((functionName) =>
    client.readContract({ address: validator, abi: VALIDATOR_ABI, functionName })));
  if (getAddress(validFactory!) !== getAddress(of.launcherFactory)) throw new Error("the validator is for another launcher factory");
  if (getAddress(validBase!) !== getAddress(base.validator)) throw new Error("the validator does not wrap Bonding V1's validator");
  const preset = sealedPreset(base, validator);
  const registered = async () => presetChange(await read<Preset>("getPreset", [SEALED_PRESET_ID]), preset, base.validator);
  if ((await read<bigint[]>("getPresetIds")).includes(SEALED_PRESET_ID)) {
    const change = await registered();
    if (change === "taken") throw new Error("the preset id is taken by another preset");
    if (change === "none") console.log("[skip] the preset is already registered");
    else await send("presetValidator", "upsertPreset", [preset]);
  } else {
    await send("preset", "upsertPreset", [preset]);
  }

  // Read back what tokens will get, then record it.
  for (const name of ["trade", "customData"] as const) {
    if (getAddress(await read<Address>("getModuleImplementation", [MODULES[name].key])) !== wanted[name]) throw new Error(`${name} did not register`);
  }
  if ((await registered()) !== "none") throw new Error("the preset does not read back as written");
  if (process.env.DRY_RUN) return console.log("dry run: the deployment record was not changed");
  of.sealedPreset = {
    presetId: SEALED_PRESET_ID.toString(),
    basedOn: bondingV1.toString(),
    validator,
    tradeModule: { tag: MODULES.trade.tag, key: MODULES.trade.key },
    customDataModule: { tag: MODULES.customData.tag, key: MODULES.customData.key },
    txHashes: record.txHashes,
  };
  for (const file of FILES) writeFileSync(file, `${JSON.stringify(deployments, null, 2)}\n`);
  console.log("the modules and the preset are registered and recorded");
}

const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key) {
  console.error("usage: PRIVATE_KEY=0x... tsx scripts/openfour-register-modules.ts");
  process.exit(2);
}
main(key).catch((err) => {
  console.error(err instanceof Error ? err.message.split("\n")[0] : "failed");
  process.exit(1);
});
