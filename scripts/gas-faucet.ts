// The faucet behind the raise page's "Get test BNB" button (contracts/src/testnet/GasFaucet.sol). BSC testnet only.
//
//   PRIVATE_KEY=0x... tsx scripts/gas-faucet.ts --deploy                 deploy it with 0.1 tBNB and write the record
//   PRIVATE_KEY=0x... tsx scripts/gas-faucet.ts --operator 0x<address>   let this wallet pay out, and give it gas
//
// The operator's private key never comes here. It goes only into the site's FAUCET_PRIVATE_KEY setting on Vercel.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http, isAddress, parseAbi, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";

const recordPath = new URL("../apps/web/src/data/gas-faucet.json", import.meta.url);
const artifactPath = new URL("../contracts/out/GasFaucet.sol/GasFaucet.json", import.meta.url);
const DAILY_LIMIT = 25n;

const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key) throw new Error("set PRIVATE_KEY to a funded BSC testnet account");
const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const client = createPublicClient({ chain: bscTestnet, transport });
const wallet = createWalletClient({ account: privateKeyToAccount(key), chain: bscTestnet, transport });
if (await client.getChainId() !== bscTestnet.id) throw new Error("expected BSC testnet (97)");
const gasPrice = gasPriceWithFloor(await client.getGasPrice());

async function confirmed(hash: Hex, what: string) {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${what} reverted: ${hash}`);
  console.log(`${what}: ${hash}`);
  return receipt;
}

const operator = process.argv[process.argv.indexOf("--operator") + 1];
if (process.argv.includes("--deploy")) {
  if (existsSync(recordPath)) throw new Error("a faucet is already recorded");
  const { abi, bytecode } = JSON.parse(readFileSync(artifactPath, "utf8")) as { abi: []; bytecode: { object: Hex } };
  const { contractAddress } = await confirmed(await wallet.deployContract({
    abi, bytecode: bytecode.object, args: [DAILY_LIMIT] as never, value: parseEther("0.1"), gasPrice,
  }), "deployed");
  writeFileSync(recordPath, `${JSON.stringify({ chainId: 97, address: contractAddress }, null, 2)}\n`);
  console.log(`faucet ${contractAddress}`);
} else if (process.argv.includes("--operator") && isAddress(operator ?? "")) {
  const { address } = JSON.parse(readFileSync(recordPath, "utf8")) as { address: Address };
  await confirmed(await wallet.writeContract({
    address, abi: parseAbi(["function setOperator(address)"]), functionName: "setOperator", args: [operator as Address], gasPrice,
  }), "operator set");
  const missing = parseEther("0.005") - await client.getBalance({ address: operator as Address });
  if (missing > 0n) await confirmed(await wallet.sendTransaction({ to: operator as Address, value: missing, gasPrice }), `sent ${formatEther(missing)} tBNB for gas`);
} else {
  throw new Error("use --deploy, or --operator 0x<address>");
}
