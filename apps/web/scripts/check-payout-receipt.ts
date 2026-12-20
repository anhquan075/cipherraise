// Read-only preflight for the Raise page. No wallet, signature or decryption.
import { createPublicClient, http, isAddress, isHash, zeroAddress, type Chain, type Transport } from "viem";
import { bscTestnet } from "viem/chains";
import { LAUNCHER_ABI } from "../src/lib/contracts.ts";
import { readPayoutEvidence } from "../src/lib/verify-payout.ts";

const [kind, address, owner, hash] = process.argv.slice(2);
if (!(kind === "refund" || kind === "share" || kind === "dividend" || kind === "leftover") ||
    !isAddress(address) || !isAddress(owner) || !isHash(hash)) {
  console.error("Usage: pnpm exec tsx apps/web/scripts/check-payout-receipt.ts <refund|share|dividend|leftover> <launcher> <contributor> <tx>");
  process.exit(2);
}
const client = createPublicClient<Transport, Chain | undefined>({
  chain: bscTestnet,
  transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com"),
});
try {
  if (await client.getChainId() !== 97) throw new Error();
  const receipt = await client.getTransactionReceipt({ hash });
  const read = (functionName: "cQuote" | "taxVault" | "shareToken") =>
    client.readContract({ address, abi: LAUNCHER_ABI, functionName, blockNumber: receipt.blockNumber });
  const [cQuote, taxVault, shareToken] = await Promise.all([
    read("cQuote"), kind === "dividend" ? read("taxVault") : zeroAddress, read("shareToken"),
  ]);
  const result = await readPayoutEvidence(client, owner, { address, cQuote, taxVault, shareToken }, kind, receipt);
  if (typeof result === "string") {
    console.error(`Not verified: ${result}`);
    process.exitCode = 1;
  } else {
    console.log(`Chain 97, block ${result.blockNumber}: isolated ${kind} receipt and historical handles available.`);
    console.log("Amount NOT verified. Check the balance change with the contributor's wallet on Raise.");
  }
} catch {
  console.error("Inconclusive. Check chain 97, receipt, launcher and archive RPC access.");
  process.exitCode = 1;
}
