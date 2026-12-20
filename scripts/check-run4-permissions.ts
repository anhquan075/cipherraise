// Read-only snapshot of our three recorded test wallets. No signatures or decryption requests.
import { createPublicClient, http, parseAbi, zeroHash, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { readFileSync } from "node:fs";

const client = createPublicClient({ chain: bscTestnet, transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com") });
const { launcher, shareToken, taxVault, walletA, walletB, walletC } = JSON.parse(
  readFileSync(new URL("../evidence/testnet-run-4-full-flow/addresses.json", import.meta.url), "utf8"),
) as Record<string, Address>;
const abi = parseAbi([
  "function aclAddress() view returns (address)",
  "function cQuote() view returns (address)",
  "function claimedTax(address) view returns (bytes32)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function persistAllowed(bytes32, address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
const factory: Address = "0x0E1265A330C048B074a93E33Ee24273F33f01342";
const wallets = { A: walletA, B: walletB, C: walletC };
const blockNumber = process.argv[2] ? BigInt(process.argv[2]) : await client.getBlockNumber();
if (await client.getChainId() !== bscTestnet.id) throw new Error("Expected chain 97");
const [block, acl, quote] = await Promise.all([
  client.getBlock({ blockNumber }),
  client.readContract({ address: factory, abi, functionName: "aclAddress", blockNumber }),
  client.readContract({ address: launcher, abi, functionName: "cQuote", blockNumber }),
]);
console.log(`Chain 97, block ${blockNumber} (${block.hash}), ACL ${acl}`);
console.log("Run 4 persistent permissions: A / B / C / public decryption");

async function check(label: string, address: Address, owner: keyof typeof wallets, functionName: "claimedTax" | "confidentialBalanceOf") {
  const handle = await client.readContract({ address, abi, functionName, args: [wallets[owner]], blockNumber });
  if (handle === zeroHash) throw new Error(`Uninitialized ${label}`);
  const flags = await Promise.all([
    ...Object.values(wallets).map((account) => client.readContract({
      address: acl, abi, functionName: "persistAllowed", args: [handle, account], blockNumber,
    })),
    client.readContract({ address: acl, abi, functionName: "isAllowedForDecryption", args: [handle], blockNumber }),
  ]);
  console.log(`${label} (${owner}): ${flags.join(" / ")}`);
  const expected = [...Object.keys(wallets).map((key) => key === owner), false];
  if (flags.some((flag, index) => flag !== expected[index])) process.exitCode = 1;
}

for (const owner of ["C", "B"] as const) await check("Share balance", shareToken, owner, "confidentialBalanceOf");
for (const owner of ["A", "B"] as const) {
  await check("Cumulative dividend", taxVault, owner, "claimedTax");
  await check("Quote balance", quote, owner, "confidentialBalanceOf");
}
console.log("Permission flags only. No value, balance delta or relayer response was checked.");
