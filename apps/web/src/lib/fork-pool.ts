import { parseAbi, zeroAddress, type Address, type PublicClient } from "viem";
import { WBNB_ADDRESS } from "./contracts.ts";

/** PancakeSwap V2 on BSC Testnet, where the fork's migrate module adds the liquidity. */
const PANCAKE_V2_FACTORY = "0x6725F303b657a9451d8BA641348b6761A6CC7a17" as Address;
const FACTORY_ABI = parseAbi(["function getPair(address tokenA, address tokenB) view returns (address pair)"]);
const TOKEN_ABI = parseAbi([
  "function tokenPhase() view returns (uint8)",
  "function migratedPools(address pool) view returns (bool)",
]);
/** `OpenFourTypes.Phase.Migrated`. */
const MIGRATED = 3;

/**
 * The PancakeSwap pool a token on our OpenFour fork moved to. The token lists its pool before the move too, so the pool
 * counts only once the token says it has migrated.
 */
export async function forkPoolOf(client: Pick<PublicClient, "readContract">, token: Address): Promise<Address | undefined> {
  const [phase, pool] = await Promise.all([
    client.readContract({ address: token, abi: TOKEN_ABI, functionName: "tokenPhase" }),
    client.readContract({ address: PANCAKE_V2_FACTORY, abi: FACTORY_ABI, functionName: "getPair", args: [token, WBNB_ADDRESS] }),
  ]);
  if (phase !== MIGRATED || pool === zeroAddress) return;
  return await client.readContract({ address: token, abi: TOKEN_ABI, functionName: "migratedPools", args: [pool] }) ? pool : undefined;
}
