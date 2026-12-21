import { createPublicClient, http } from "viem";
import { bsc, bscTestnet } from "viem/chains";
import { BSC_MAINNET_RPC, BSC_TESTNET_RPC } from "./contracts";

// Imported on demand by read-only panels, never for the initial page shell.
export const testnetClient = createPublicClient({
  chain: bscTestnet,
  transport: http(BSC_TESTNET_RPC),
  batch: { multicall: true },
});
export const mainnetClient = createPublicClient({ chain: bsc, transport: http(BSC_MAINNET_RPC) });

// Retry the entire public recording on one other node, never combine partial results.
export async function readRecording<T>(
  read: (client: typeof testnetClient, backup: boolean) => Promise<T>,
) {
  const urls = [BSC_TESTNET_RPC, "https://data-seed-prebsc-1-s1.bnbchain.org:8545"];
  for (const [index, url] of urls.entries()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      return await read(createPublicClient({
        chain: bscTestnet,
        transport: http(url, { retryCount: 0, fetchOptions: { signal: controller.signal } }),
        batch: { multicall: true },
      }), index > 0);
    } catch (error) {
      if (index === urls.length - 1) throw error;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  throw new Error("Testnet unavailable");
}
