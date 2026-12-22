import assert from "node:assert/strict";
import { createPublicClient, http, isAddressEqual, parseAbi, parseEventLogs, zeroHash, type Address, type Chain, type Hex, type Transport } from "viem";
import { bscTestnet } from "viem/chains";
import {
  CUSD_ADDRESS, DEPLOYMENTS, LAUNCHER_ABI, LAUNCHER_FACTORY_ABI, LAUNCHER_FACTORY_ADDRESS, PORTAL_ADDRESS,
} from "../src/lib/contracts.ts";
import { checkPermissions, checkRecordedRun, isFlapRun } from "../src/lib/recorded-check.ts";
import { OPENFOUR_FACTORY_ABI } from "../src/lib/openfour.ts";

const client = createPublicClient<Transport, Chain | undefined>({
  chain: bscTestnet,
  // The publicnode endpoint no longer serves the Run 7 creation receipt (block 149565784), so the default
  // is a BNB Chain dataseed node that still does. Override with BSC_TESTNET_RPC_URL (use an archive node).
  transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-dataseed.bnbchain.org"),
});
const { run: seven, previousFactories } = DEPLOYMENTS.openfour;
const original = previousFactories.openfour_v1_1_0;
assert.equal(await client.getChainId(), bscTestnet.id);
assert.equal(seven.version, original.version);
assert.equal(seven.factory, original.launcherFactory);
const creation = await client.getTransactionReceipt({ hash: seven.txHashes.create as Hex });
assert.equal(creation.transactionHash, seven.txHashes.create);
assert.equal(creation.status, "success");
assert.ok(creation.to && isAddressEqual(creation.to, seven.factory as Address));
const launches = parseEventLogs({ logs: creation.logs, abi: OPENFOUR_FACTORY_ABI, eventName: "OpenFourLauncherCreated" });
assert.ok(launches.some(log => isAddressEqual(log.address, seven.factory as Address)
  && isAddressEqual(log.args.launcher, seven.launcher as Address)));
console.log(`Run 7 creation: ${seven.version} at ${seven.factory}`);

for (const run of [4, 7, 10, 17, 22, 23] as const) {
  try {
    const result = await checkRecordedRun(client, run);
    console.log(`Run ${run} events: ${result}`);
    if (result !== "matched") {
      process.exitCode = 1;
    } else if (run !== 17) {
      const { blockNumber, flags, expected } = await checkPermissions(client, run);
      const label = run === 4 ? "B cumulative dividend (A/B/C/public)" : isFlapRun(run) ? "B cumulative dividend (A/B/C/D/E/public)" : "1 share balance (1/2/3/public)";
      console.log(`Block ${blockNumber}: ${label}: ${flags.join("/")}`);
      if (!expected) process.exitCode = 1;
    }
  } catch {
    console.error(`Run ${run} incomplete. Check BSC Testnet receipt and contract read access.`);
    process.exitCode = 1;
  }
}
async function checkKeeperAuditor() {
  assert.equal(await client.getChainId(), bscTestnet.id);
  const hashes = DEPLOYMENTS.cipherraise.evidence.txHashes;
  const [creation, first, second] = await Promise.all([
    hashes.keeper_create, hashes.keeper_contributeA, hashes.keeper_contributeB,
  ].map(async hash => {
    const receipt = await client.getTransactionReceipt({ hash: hash as Hex });
    assert.equal(receipt.transactionHash, hash);
    assert.equal(receipt.status, "success");
    return receipt;
  }));
  const historicalV3 = DEPLOYMENTS.previousDeployments.v3_0_0;
  const historicalFactory = historicalV3.launcherFactory as Address;
  const historicalCUsd = historicalV3.confidentialQuoteToken as Address;
  assert.ok(creation.to && isAddressEqual(creation.to, PORTAL_ADDRESS));
  const launches = parseEventLogs({
    logs: creation.logs, abi: LAUNCHER_FACTORY_ABI, eventName: "ConfidentialLauncherCreated",
  }).filter(log => isAddressEqual(log.address, historicalFactory));
  assert.equal(launches.length, 1);
  const address = launches[0].args.launcher;
  const abi = parseAbi([
    "event Contributed(address indexed contributor)",
    "function aclAddress() view returns (address)",
    "function persistAllowed(bytes32, address) view returns (bool)",
    "function isAllowedForDecryption(bytes32) view returns (bool)",
  ]);
  assert.ok(!isAddressEqual(first.from, second.from));
  for (const tx of [first, second]) {
    assert.ok(tx.to && isAddressEqual(tx.to, historicalCUsd));
    const events = parseEventLogs({ logs: tx.logs, abi, eventName: "Contributed" });
    assert.ok(events.some(log => isAddressEqual(log.address, address) && isAddressEqual(log.args.contributor, tx.from)));
  }
  const blockNumber = await client.getBlockNumber();
  const raise = { address, abi: LAUNCHER_ABI, blockNumber };
  const [auditor, acl, a, b] = await Promise.all([
    client.readContract({ ...raise, functionName: "auditor" }),
    client.readContract({ address: historicalFactory, abi, blockNumber, functionName: "aclAddress" }),
    client.readContract({ ...raise, functionName: "contributions", args: [first.from] }),
    client.readContract({ ...raise, functionName: "contributions", args: [second.from] }),
  ]);
  assert.ok(isAddressEqual(first.from, auditor));
  assert.ok(a !== zeroHash && b !== zeroHash && a !== b);
  const access = { address: acl, abi, blockNumber };
  for (const handle of [a, b]) {
    const flags = await Promise.all([
      client.readContract({ ...access, functionName: "persistAllowed", args: [handle, auditor] }),
      client.readContract({ ...access, functionName: "persistAllowed", args: [handle, second.from] }),
      client.readContract({ ...access, functionName: "isAllowedForDecryption", args: [handle] }),
    ]);
    assert.deepEqual(flags, [true, handle === b, false]);
  }
  console.log(`Block ${blockNumber}: keeper raise ${address}: A (auditor) allowed on both, B on own only, public off.`);
}

await checkKeeperAuditor();
console.log("No private values decrypted or verified.");
