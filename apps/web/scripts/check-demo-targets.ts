// pnpm exec tsx apps/web/scripts/check-demo-targets.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, parseEther, parseUnits, zeroAddress, zeroHash, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { mineTaxTokenSalt } from "../../../scripts/mine-salt.ts";
import snapshot from "../src/data/preset-checks.json" with { type: "json" };
import {
  ADAPTER_ABI, CUSD_ADDRESS, CWBNB_ADDRESS, DEPLOYMENTS, LAUNCHER_ABI, LAUNCHER_FACTORY_ADDRESS,
  PORTAL_ABI, PORTAL_ADDRESS, QUOTE_USD_ADDRESS, TOKEN_IMPL_ADDRESS, VAULT_FACTORY_ADDRESS, WBNB_ADDRESS,
} from "../src/lib/contracts.ts";
import { FLAP_DEFAULTS, FLAP_PRESETS, OF_DEFAULTS, OF_PRESETS, flapRequest, openFourRequest } from "../src/lib/create-request.ts";
import { checkMinimumRaise } from "../src/lib/creation-floor.ts";
import { OPENFOUR_CORE_ADDRESS, OPENFOUR_FACTORY_ADDRESS, OPENFOUR_QUOTE_ADAPTER_ADDRESS } from "../src/lib/openfour.ts";

assert.deepEqual(
  readFileSync(new URL("../src/data/bsc-testnet.json", import.meta.url)),
  readFileSync(new URL("../../../contracts/deployments/bsc-testnet.json", import.meta.url)),
  "Web deployment data differs from the contract deployment record",
);
const client = createPublicClient({
  chain: bscTestnet,
  transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com"),
});
assert.equal(await client.getChainId(), bscTestnet.id);
const replay = process.argv.includes("--snapshot");
const blockNumber = replay ? BigInt(snapshot.block) : await client.getBlockNumber();
const portal = { address: PORTAL_ADDRESS, abi: PORTAL_ABI, blockNumber } as const;
const run1 = DEPLOYMENTS.cipherraise.livePhase3E2E.run1.launcher as Address;
const factory = {
  address: OPENFOUR_FACTORY_ADDRESS, blockNumber,
  abi: parseAbi(["function openFourCore() view returns (address)", "function implementation() view returns (address)"]),
} as const;
const [account, fee, [enabled, bps], core, implementation, flapImplementation] = await Promise.all([
  client.readContract({ address: run1, abi: LAUNCHER_ABI, functionName: "creator", blockNumber }),
  client.readContract({ ...portal, functionName: "SALT_LOCK_FEE" }),
  client.readContract({ ...portal, functionName: "launcherFactoryMultiplier", args: [LAUNCHER_FACTORY_ADDRESS] }),
  client.readContract({ ...factory, functionName: "openFourCore" }),
  client.readContract({ ...factory, functionName: "implementation" }),
  client.readContract({
    address: LAUNCHER_FACTORY_ADDRESS, abi: parseAbi(["function beaconImplementation() view returns (address)"]),
    functionName: "beaconImplementation", blockNumber,
  }),
]);
if (replay) {
  assert.equal(fee, parseEther(snapshot.saltFeeBNB));
  assert.equal(LAUNCHER_FACTORY_ADDRESS, snapshot.flap.factory);
  assert.equal(OPENFOUR_FACTORY_ADDRESS, snapshot.openfour.factory);
}
assert.equal(core.toLowerCase(), OPENFOUR_CORE_ADDRESS.toLowerCase());
assert.equal(implementation.toLowerCase(), DEPLOYMENTS.openfour.launcherImplementation.toLowerCase());
assert.notEqual(await client.readContract({
  address: core, abi: parseAbi(["function signer() view returns (address)"]), functionName: "signer", blockNumber,
}), zeroAddress);
for (const [address, version] of [[flapImplementation, DEPLOYMENTS.cipherraise.version], [implementation, DEPLOYMENTS.openfour.version]] as const) {
  assert.equal(await client.readContract({ address, abi: LAUNCHER_ABI, functionName: "version", blockNumber }), version);
}
console.log(`BSC Testnet block ${blockNumber}. Flap multiplier enabled=${enabled}, effective=${enabled ? bps : 10000} bps. Fee=${fee} wei.`);
assert.ok(checkMinimumRaise(parseUnits(FLAP_PRESETS.cUSD.minRaise, 6), enabled ? bps : 10000).ok);

async function checkQuote(address: Address, expected: Address, native: boolean) {
  const adapter = { address, abi: ADAPTER_ABI, blockNumber } as const;
  const [wrapper, underlying, isNative] = await Promise.all([
    client.readContract({ ...adapter, functionName: "confidentialQuoteToken" }),
    client.readContract({ ...adapter, functionName: "underlyingToken" }),
    client.readContract({ ...adapter, functionName: "isNative" }),
  ]);
  assert.equal(wrapper.toLowerCase(), expected.toLowerCase());
  assert.equal(underlying.toLowerCase(), (expected === CUSD_ADDRESS ? QUOTE_USD_ADDRESS : WBNB_ADDRESS).toLowerCase());
  assert.equal(isNative, native);
}

const { salt } = mineTaxTokenSalt({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
for (const [label, preset] of Object.entries(FLAP_PRESETS)) {
  await checkQuote(preset.quoteAdapter, label === "cUSD" ? CUSD_ADDRESS : CWBNB_ADDRESS, label === "cWBNB");
  const vaultAdapter = await client.readContract({
    address: VAULT_FACTORY_ADDRESS, abi: parseAbi(["function quoteAdapters(address) view returns (address)"]),
    functionName: "quoteAdapters", args: [label === "cUSD" ? QUOTE_USD_ADDRESS : zeroAddress], blockNumber,
  });
  assert.equal(vaultAdapter.toLowerCase(), preset.quoteAdapter.toLowerCase());
  const request = flapRequest({ ...FLAP_DEFAULTS, ...preset, salt }, account, fee);
  const { result } = await client.simulateContract({ ...request, blockNumber });
  assert.notEqual(result, zeroAddress);
  console.log(`Flap ${label}: newLauncher simulation passed`);
}
await checkQuote(OPENFOUR_QUOTE_ADAPTER_ADDRESS, CWBNB_ADDRESS, false);
const template = openFourRequest({ ...OF_DEFAULTS, ...OF_PRESETS[0] }, account);
await assert.rejects(client.simulateContract({
  ...template,
  abi: [...template.abi, ...parseAbi(["error InvalidToken()"])],
  args: [{ ...template.args[0], paramsHash: zeroHash }],
  blockNumber,
}), /InvalidToken\(\)/);
console.log("OpenFour fork: empty commitment rejected");
for (const preset of OF_PRESETS) {
  const request = openFourRequest({ ...OF_DEFAULTS, ...preset }, account);
  const { result } = await client.simulateContract({ ...request, blockNumber });
  assert.notEqual(result, zeroAddress);
  console.log(`OpenFour fork ${preset.label}: create simulation passed`);
}
console.log("Creation only. No transactions, signatures or salt reservations. Launch depends on final totals and current chain state.");
