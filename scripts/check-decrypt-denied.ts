// Shows the access rule, not just the absence of a plain number: a wallet that is neither the contributor nor the
// auditor asks Zama to decrypt a contribution, by user decryption and by public decryption, and must be refused.
//
//   tsx scripts/check-decrypt-denied.ts <launcher> <contributor>
//
// No funded key is needed: the asking wallet is made fresh and never sends a transaction. Only the access-control
// refusal counts. A timeout, a rate limit or a relayer outage is "inconclusive" and fails the check (see
// `classifyDecrypt`). Exit 0 only when both attempts were refused.
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { classifyDecrypt } from "./amount-leak.ts";

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const chain = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
} as const;
const publicClient = createPublicClient({ chain, transport: http(rpc) });

async function main(launcher: Address, contributor: Address) {
  const handle = (await publicClient.readContract({
    address: launcher,
    abi: parseAbi(["function contributions(address) view returns (bytes32)"]),
    functionName: "contributions",
    args: [contributor],
  })) as Hex;
  if (/^0x0+$/.test(handle)) throw new Error("that wallet has no contribution handle on this raise");

  const stranger = privateKeyToAccount(generatePrivateKey());
  const sdk = new ZamaSDK(
    createConfig({
      chains: [bscTestnet],
      publicClient,
      walletClient: createWalletClient({ account: stranger, chain, transport: http(rpc) }),
      relayers: { [bscTestnet.id]: node() },
    }),
  );

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["user decryption by a stranger", () => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: launcher }])],
    ["public decryption of the contribution", () => sdk.decryption.decryptPublicValues([handle])],
  ];
  let failed = false;
  for (const [name, run] of attempts) {
    const outcome = classifyDecrypt(await run().then(() => ({ ok: true as const }), (error) => ({ ok: false as const, error })));
    console.log(`${name}: ${outcome}`);
    if (outcome !== "refused") failed = true;
  }
  sdk.terminate();
  process.exit(failed ? 1 : 0);
}

const [launcher, contributor] = process.argv.slice(2);
if (!launcher || !contributor) {
  console.error("usage: tsx scripts/check-decrypt-denied.ts <launcher> <contributor>");
  process.exit(2);
}
main(launcher as Address, contributor as Address).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
