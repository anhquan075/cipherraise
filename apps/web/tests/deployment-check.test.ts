import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDeployments } from "../src/lib/deployment-check.ts";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };

const { cipherraise: flap, openfour } = deployment;
const block = 149692738n;
const previous = openfour.previousFactories.openfour_v1_2_0;

function fixture() {
  const responses = new Map([
    [flap.launcherFactory, flap.launcherBeacon],
    [flap.crowdTaxVaultFactory, flap.vaultBeacon],
    [flap.launcherBeacon, flap.verification.contracts.launcherImplementation.address],
    [flap.vaultBeacon, flap.verification.contracts.vaultImplementation.address],
    [openfour.launcherFactory, openfour.launcherImplementation],
    [previous.launcherFactory, previous.launcherImplementation],
    [openfour.run.factory, openfour.previousFactories.openfour_v1_1_0.launcherImplementation],
  ]);
  const reads: string[] = [];
  const client = {
    getChainId: async () => 97,
    getBlockNumber: async () => block,
    readContract: async ({ address, functionName, blockNumber }: { address: string; functionName: string; blockNumber: bigint }) => {
      assert.equal(blockNumber, block);
      assert.equal(functionName, [flap.launcherFactory, flap.crowdTaxVaultFactory].includes(address) ? "beacon" : "implementation");
      reads.push(address);
      const result = responses.get(address);
      if (!result) throw new Error("RPC unavailable");
      return result;
    },
  } as unknown as Parameters<typeof checkDeployments>[0];
  return { client, reads, responses };
}

test("both Flap paths and three OpenFour factories match at one block", async () => {
  const { client, reads, responses } = fixture();
  assert.deepEqual(await checkDeployments(client), { blockNumber: block, mismatches: [] });
  assert.deepEqual(reads.sort(), [...responses.keys()].sort());
});

test("the retired vault and the previous factory cannot be mistaken for current targets", async () => {
  const { client, responses } = fixture();
  assert.equal(flap.pendingGuardianApproval.vault.version, "v2.1.1");
  assert.notEqual(flap.pendingGuardianApproval.vault.address, flap.supersededVault.address);
  responses.set(flap.vaultBeacon, flap.supersededVault.address);
  responses.set(openfour.launcherFactory, previous.launcherImplementation);
  assert.deepEqual((await checkDeployments(client)).mismatches, ["Flap tax vault implementation", "New raises implementation"]);
});

test("a changed beacon, a staged vault and a swapped Run 7 target are not matches", async () => {
  const { client, responses } = fixture();
  responses.set(flap.launcherFactory, flap.vaultBeacon);
  responses.set(flap.vaultBeacon, flap.pendingGuardianApproval.vault.address);
  responses.set(openfour.run.factory, openfour.launcherImplementation);
  assert.deepEqual((await checkDeployments(client)).mismatches, [
    "Flap launcher beacon", "Flap tax vault implementation", "Run 7 implementation",
  ]);
});

test("wrong chain and incomplete reads cannot produce a match", async () => {
  const { client, reads, responses } = fixture();
  await assert.rejects(checkDeployments({ ...client, getChainId: async () => 56 }), /Expected BSC Testnet/);
  assert.equal(reads.length, 0);
  responses.delete(openfour.launcherFactory);
  await assert.rejects(checkDeployments(client), /RPC unavailable/);
});
