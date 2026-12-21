import { isAddressEqual, parseAbi, type Address, type PublicClient } from "viem";
import deployment from "../data/bsc-testnet.json" with { type: "json" };

const { cipherraise: flap, openfour } = deployment;
const { launcherImplementation, vaultImplementation } = flap.verification.contracts;
const original = openfour.previousFactories.openfour_v1_1_0;
const previous = openfour.previousFactories.openfour_v1_2_0;

export const targets = [
  { label: "Flap launcher", factory: flap.launcherFactory, beacon: flap.launcherBeacon, implementation: launcherImplementation.address },
  { label: "Flap tax vault", factory: flap.crowdTaxVaultFactory, beacon: flap.vaultBeacon, implementation: vaultImplementation.address },
  { label: "New raises", version: openfour.version, factory: openfour.launcherFactory, implementation: openfour.launcherImplementation },
  { label: "Previous factory", version: previous.version, factory: previous.launcherFactory, implementation: previous.launcherImplementation },
  { label: "Run 7", version: original.version, factory: original.launcherFactory, implementation: original.launcherImplementation },
] as const;

const abi = parseAbi(["function beacon() view returns (address)", "function implementation() view returns (address)"]);

export async function checkDeployments(client: Pick<PublicClient, "getChainId" | "getBlockNumber" | "readContract">) {
  if (await client.getChainId() !== 97) throw new Error("Expected BSC Testnet");
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const read = (address: string, functionName: "beacon" | "implementation") =>
    client.readContract({ address: address as Address, abi, functionName, blockNumber });
  const checks = await Promise.all(targets.map(async target => {
    const beacon = "beacon" in target ? target.beacon : undefined;
    const [actualBeacon, implementation] = await Promise.all([
      beacon && read(target.factory, "beacon"),
      read(beacon ?? target.factory, "implementation"),
    ]);
    if (beacon && (!actualBeacon || !isAddressEqual(actualBeacon, beacon as Address))) return `${target.label} beacon`;
    return isAddressEqual(implementation, target.implementation as Address) ? null : `${target.label} implementation`;
  }));
  return { blockNumber, mismatches: checks.filter(check => check !== null) };
}
