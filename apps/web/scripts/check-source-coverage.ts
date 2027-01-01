import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, getAddress, http, parseAbi } from "viem";
import { bscTestnet } from "viem/chains";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { unmatchedSources, verifiedSources } from "../src/lib/proof-ledger.ts";

assert.deepEqual(
  readFileSync(new URL("../src/data/bsc-testnet.json", import.meta.url)),
  readFileSync(new URL("../../../contracts/deployments/bsc-testnet.json", import.meta.url)),
  "Deployment records differ",
);
const client = createPublicClient({
  chain: bscTestnet,
  transport: http("https://bsc-testnet-rpc.publicnode.com"),
});
assert.equal(await client.getChainId(), bscTestnet.id);
const blockNumber = await client.getBlockNumber();
const { cipherraise: flap, openfour, priceLimit } = deployment;
const abi = parseAbi(["function beacon() view returns (address)", "function implementation() view returns (address)"]);
const read = (target: string, functionName: "beacon" | "implementation") =>
  client.readContract({ address: getAddress(target), abi, functionName, blockNumber });

assert.equal(await read(flap.launcherFactory, "beacon"), getAddress(flap.launcherBeacon));
assert.equal(await read(flap.crowdTaxVaultFactory, "beacon"), getAddress(flap.vaultBeacon));
assert.equal(await read(priceLimit.launcherFactory, "beacon"), getAddress(priceLimit.launcherBeacon));
assert.equal(await read(openfour.launcherFactory, "implementation"), getAddress(openfour.launcherImplementation));
assert.equal(getAddress(openfour.shareTokenDeployer), getAddress(flap.shareTokenDeployer));
const targets = {
  confidentialQuoteToken: flap.confidentialQuoteToken,
  confidentialWbnbToken: flap.confidentialWbnbToken,
  erc20QuoteAdapter: flap.erc20QuoteAdapter,
  nativeQuoteAdapter: flap.nativeQuoteAdapter,
  shareTokenDeployer: flap.shareTokenDeployer,
  launcherFactory: flap.launcherFactory,
  crowdTaxVaultFactory: flap.crowdTaxVaultFactory,
  launcherImplementation: await read(flap.launcherBeacon, "implementation"),
  vaultImplementation: await read(flap.vaultBeacon, "implementation"),
  openFourFactory: openfour.launcherFactory,
  openFourImplementation: openfour.launcherImplementation,
  openFourWbnbAdapter: openfour.wbnbQuoteAdapter,
  priceLimitFactory: priceLimit.launcherFactory,
  priceLimitImplementation: await read(priceLimit.launcherBeacon, "implementation"),
  portalLaunchLibrary: priceLimit.portalLaunchLibrary,
  priceLevelsLibrary: priceLimit.priceLevelsLibrary,
};
console.log(`BSC Testnet block ${blockNumber}: all three factory beacons and OpenFour implementation checked.`);

const { contracts } = verifiedSources(deployment);
const unmatched = unmatchedSources(deployment);
assert.deepEqual(Object.keys(contracts).sort(), Object.keys(targets).sort(), "Review the matched source list");
assert.equal(unmatched.length, 5, "Review the unmatched source list");
const seen = new Set<string>();
async function checkSource(address: string, expected: "match" | "exact_match" | null) {
  const target = getAddress(address);
  assert.ok(!seen.has(target), `Duplicate entry: ${target}`);
  seen.add(target);
  const code = await client.getCode({ address: target, blockNumber });
  assert.ok(code && code !== "0x", `Missing runtime code: ${target}`);
  const response = await fetch(`https://sourcify.dev/server/v2/contract/97/${target}`, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, expected ? 200 : 404, `Unexpected Sourcify response for ${target}: ${response.status}`);
  const result = await response.json();
  assert.equal(result.chainId, "97");
  assert.equal(getAddress(result.address), target);
  assert.equal(result.runtimeMatch, expected, `Review the Proof label for ${target}`);
}

for (const name of Object.keys(contracts) as (keyof typeof contracts)[]) {
  const { address, url } = contracts[name];
  assert.equal(getAddress(address), getAddress(targets[name]), `Stale source address: ${name}`);
  const match = "match";
  await checkSource(address, match);
  assert.equal(url, `https://repo.sourcify.dev/97/${address}`);
  const page = await fetch(url, { signal: AbortSignal.timeout(15000) });
  await page.body?.cancel();
  assert.equal(page.status, 200, `Source page unavailable: ${url}`);
  console.log(`${name}: runtime ${match}, source page reachable`);
}
for (const [name, candidate] of Object.entries(flap.pendingGuardianApproval)) {
  const expectedMatch = name === "vault" ? "exact_match" : "match";
  await checkSource(candidate.address, expectedMatch);
  console.log(`${name} ${candidate.version}: runtime ${expectedMatch}, not active on the beacon`);
}
for (const [name, address] of unmatched) {
  await checkSource(address, null);
  console.log(`${name}: no Sourcify record`);
}
console.log(`${seen.size} addresses checked. No verification submissions or transactions sent.`);
