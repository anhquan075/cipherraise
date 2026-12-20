import { readFileSync } from "node:fs";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, http, parseAbi, type Address } from "viem";
import { bscTestnet as chain } from "viem/chains";

const deployment = JSON.parse(readFileSync(new URL("../contracts/deployments/bsc-testnet.json", import.meta.url), "utf8"));
const { version, livePhase3E2E: { run1 } } = deployment.cipherraise;
const abi = parseAbi([
  "function totalRaised() view returns (bytes32)",
  "function unwrapRequestId() view returns (bytes32)",
  "function revealedTotal() view returns (uint64)",
]);

async function sample() {
  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const publicClient = createPublicClient({ chain, transport: http(rpc) });
  if (await publicClient.getChainId() !== 97) throw new Error("Wrong network");
  const blockNumber = await publicClient.getBlockNumber();
  const contract = { address: run1.launcher as Address, abi, blockNumber };
  const [total, unwrap, expected] = await Promise.all([
    publicClient.readContract({ ...contract, functionName: "totalRaised" }),
    publicClient.readContract({ ...contract, functionName: "unwrapRequestId" }),
    publicClient.readContract({ ...contract, functionName: "revealedTotal" }),
  ]);
  if (expected <= 0n || expected !== BigInt(run1.revealedTotal)
    || total !== run1.handles.totalHandle || unwrap !== run1.handles.unwrapRequestId) {
    throw new Error("Run 1 public records differ");
  }

  // The viem adapter requires a wallet client. Neither an account nor a signing key is supplied.
  const sdk = new ZamaSDK(createConfig({
    chains: [bscTestnet],
    publicClient,
    walletClient: createWalletClient({ chain, transport: http(rpc) }),
    relayers: { [bscTestnet.id]: node() },
  }));
  try {
    for (const [label, handle] of [["total", total], ["unwrap", unwrap]] as const) {
      const started = new Date().toISOString();
      const before = performance.now();
      const result = await sdk.decryption.decryptPublicValues([handle]);
      const ms = Math.round(performance.now() - before);
      if (String(result.clearValues[handle]) !== String(expected)) throw new Error("Public result mismatch");
      console.log(`${version} Run 1 block ${blockNumber} ${started} ${label} ${ms} ms matched`);
    }
  } finally {
    sdk.terminate();
  }
}

sample().catch((error: unknown) => {
  console.error("Public timing incomplete:", error instanceof Error ? error.name : "unknown failure");
  process.exitCode = 1;
});
