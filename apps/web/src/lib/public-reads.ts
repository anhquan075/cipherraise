import { createPublicClient, http } from "viem";
import { bsc, bscTestnet } from "wagmi/chains";
import { BSC_MAINNET_RPC } from "./contracts";
import { BSC_TESTNET_RPC } from "./wagmi";

// Imported on demand by read-only panels, never for the initial page shell.
export const testnetClient = createPublicClient({
  chain: bscTestnet,
  transport: http(BSC_TESTNET_RPC),
  batch: { multicall: true },
});
export const mainnetClient = createPublicClient({ chain: bsc, transport: http(BSC_MAINNET_RPC) });
