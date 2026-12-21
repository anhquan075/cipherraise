import { createPublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC } from "./contracts";
import { createAppRoutedFetch, createDynamicRpcTransport, getRpcMode, getRpcTimeoutMs } from "./nym-transport";
import { http } from "viem";

// Imported on demand by read-only panels, never for the initial page shell.
export const testnetClient = createPublicClient({
  chain: bscTestnet,
  transport: createDynamicRpcTransport(BSC_TESTNET_RPC),
  batch: { multicall: true },
});

// Retry the entire public recording on one other node, never combine partial results.
export async function readRecording<T>(
  read: (client: typeof testnetClient, backup: boolean) => Promise<T>,
) {
  const urls = [BSC_TESTNET_RPC, "https://data-seed-prebsc-1-s1.bnbchain.org:8545"];
  const nym = getRpcMode() === "nym";
  const timeoutMs = getRpcTimeoutMs();
  const fetchFn = nym ? createAppRoutedFetch() : undefined;
  for (const [index, url] of urls.entries()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await read(createPublicClient({
        chain: bscTestnet,
        transport: http(url, { retryCount: 0, timeout: timeoutMs, fetchFn, fetchOptions: { signal: controller.signal } }),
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
