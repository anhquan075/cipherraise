import { bscTestnet } from "viem/chains";
import { checkOpen, type FlowContext, type FlowRaise } from "./contribute-flow.ts";
import { PRIVATE_WHITELIST_ABI } from "./contracts.ts";
import { WHITELIST_ADDRESS } from "./member-list.ts";
import type { proveMembership } from "./private-whitelist.ts";
import { waitForRaiseTx } from "./raise-receipts.ts";

/**
 * Proves that a member is on the list of a raise and admits the connected wallet. The proof is made here: the secret and the
 * member's code stay in the browser.
 */
export async function joinList(
  { client, wallet, account, onStatus }: Pick<FlowContext, "client" | "wallet" | "account" | "onStatus">,
  raise: Pick<FlowRaise, "address" | "saleDeadline">,
  { secret, codes, prove }: { secret: string; codes: string[]; prove: typeof proveMembership },
) {
  await checkOpen({ client }, raise);
  onStatus("Making your proof in this browser. It takes a few seconds.");
  const proof = await prove({ secret, codes, wallet: account, chainId: bscTestnet.id, whitelist: WHITELIST_ADDRESS, raise: raise.address });
  const nullifier = BigInt(proof.nullifier);
  const contract = { address: WHITELIST_ADDRESS, abi: PRIVATE_WHITELIST_ABI } as const;
  if (await client.readContract({ ...contract, functionName: "nullifierUsed", args: [raise.address, nullifier] })) {
    throw new Error("Your code already let another wallet into this raise. Switch to that wallet.");
  }
  const request = {
    ...contract, functionName: "join", chain: bscTestnet, account: wallet.account ?? account,
    args: [raise.address, account, nullifier, proof.points.map(BigInt) as unknown as readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint]],
    gas: 500_000n,
  } as const;
  await client.simulateContract(request);
  onStatus("Confirm in your wallet. The proof does not say which member you are.");
  const hash = await wallet.writeContract(request);
  onStatus("Waiting for BSC Testnet.");
  return waitForRaiseTx(client, raise.address, account, "join", hash);
}
