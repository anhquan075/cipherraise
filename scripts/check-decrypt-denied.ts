// Shows the access rule, not just the absence of a plain number: a wallet that is neither the contributor nor the
// auditor asks Zama to decrypt a contribution, by user decryption and by public decryption, and must be refused.
//
//   [PRIVATE_KEY=0x...] tsx scripts/check-decrypt-denied.ts <launcher> <contributor> [shareToken]
//
// No funded key is needed: the asking wallet is made fresh and never sends a transaction. Only the access-control
// refusal counts. With a share token it also tries the contributor's share balance. If PRIVATE_KEY is the contributor's
// own key, a positive control runs first: the owner must be able to decrypt the same handle, which separates a real
// access rule from an SDK or relayer that refuses everyone. A timeout, a rate limit or a relayer outage is "inconclusive" and fails the check (see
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

async function main(launcher: Address, contributor: Address, shareToken?: Address) {
  const handle = (await publicClient.readContract({
    address: launcher,
    abi: parseAbi(["function contributions(address) view returns (bytes32)"]),
    functionName: "contributions",
    args: [contributor],
  })) as Hex;
  if (/^0x0+$/.test(handle)) throw new Error("that wallet has no contribution handle on this raise");

  const sdkFor = (account: ReturnType<typeof privateKeyToAccount>) =>
    new ZamaSDK(
      createConfig({
        chains: [bscTestnet],
        publicClient,
        walletClient: createWalletClient({ account, chain, transport: http(rpc) }),
        relayers: { [bscTestnet.id]: node() },
      }),
    );

  let controlFailed = false;
  const ownerKey = process.env.PRIVATE_KEY as Hex | undefined;
  if (ownerKey && privateKeyToAccount(ownerKey).address.toLowerCase() === contributor.toLowerCase()) {
    const ownerSdk = sdkFor(privateKeyToAccount(ownerKey));
    const control = await ownerSdk.decryption
      .decryptValues([{ encryptedValue: handle, contractAddress: launcher }])
      .then(() => "decrypted", (error: unknown) => `failed (${error instanceof Error ? error.message.slice(0, 120) : "error"})`);
    console.log(`positive control, the contributor decrypts their own contribution: ${control}`);
    controlFailed = control !== "decrypted";
    ownerSdk.terminate();
  } else {
    console.log("positive control: skipped (PRIVATE_KEY is not the contributor's key)");
  }

  const sdk = sdkFor(privateKeyToAccount(generatePrivateKey()));
  const shareHandle = shareToken
    ? ((await publicClient.readContract({
        address: shareToken,
        abi: parseAbi(["function confidentialBalanceOf(address) view returns (bytes32)"]),
        functionName: "confidentialBalanceOf",
        args: [contributor],
      })) as Hex)
    : undefined;

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["user decryption by a stranger", () => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: launcher }])],
    ["public decryption of the contribution", () => sdk.decryption.decryptPublicValues([handle])],
  ];
  if (shareToken && shareHandle && !/^0x0+$/.test(shareHandle)) {
    attempts.push(["user decryption of the share by a stranger", () => sdk.decryption.decryptValues([{ encryptedValue: shareHandle, contractAddress: shareToken }])]);
  } else if (shareToken) {
    console.log("share: the contributor holds no share handle yet (not claimed), so there is nothing to attack");
  }
  let failed = controlFailed;
  for (const [name, run] of attempts) {
    const outcome = classifyDecrypt(await run().then(() => ({ ok: true as const }), (error) => ({ ok: false as const, error })));
    console.log(`${name}: ${outcome}`);
    if (outcome !== "refused") failed = true;
  }
  sdk.terminate();
  process.exit(failed ? 1 : 0);
}

const [launcher, contributor, shareToken] = process.argv.slice(2);
if (!launcher || !contributor) {
  console.error("usage: tsx scripts/check-decrypt-denied.ts <launcher> <contributor> [shareToken]");
  process.exit(2);
}
main(launcher as Address, contributor as Address, shareToken as Address | undefined).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
