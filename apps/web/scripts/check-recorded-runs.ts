import { createPublicClient, http, type Chain, type Transport } from "viem";
import { bscTestnet } from "viem/chains";
import { checkPermissions, checkRecordedRun } from "../src/lib/recorded-check.ts";

const client = createPublicClient<Transport, Chain | undefined>({
  chain: bscTestnet,
  transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com"),
});
for (const run of [2, 4, 7] as const) {
  try {
    const result = await checkRecordedRun(client, run);
    console.log(`Run ${run} events: ${result}`);
    if (result !== "matched") {
      process.exitCode = 1;
    } else if (run !== 2) {
      const { blockNumber, flags, expected } = await checkPermissions(client, run);
      const label = run === 4 ? "B cumulative dividend (A/B/C/public)" : "1 share balance (1/2/3/public)";
      console.log(`Block ${blockNumber}: ${label}: ${flags.join("/")}`);
      if (!expected) process.exitCode = 1;
    }
  } catch {
    console.error(`Run ${run} incomplete. Check BSC Testnet receipt and contract read access.`);
    process.exitCode = 1;
  }
}
console.log("No private values decrypted or verified.");
