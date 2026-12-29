// Creates one raise with hidden price limits on BSC Testnet (chain 97) and joins it with the same wallet, so that the
// hosted keeper has one to take from the deadline to launch. The wallet is the team's, and it is the only one: once the
// raise closes, its amount is public.
//
//   PRIVATE_KEY=0x... tsx scripts/price-raise.ts          simulate the creation only, sends nothing
//   PRIVATE_KEY=0x... tsx scripts/price-raise.ts --send   create it and contribute, six transactions and about 0.007 tBNB
//
// PRIVATE_KEY_FILE works too. The raise closes 15 minutes after it is created. Nothing here closes or launches it.
import { readFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet as zamaBscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient, createWalletClient, formatEther, http, parseAbi, parseEther, parseEventLogs, parseUnits, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { FLAP_DEFAULTS, flapRequest } from "../apps/web/src/lib/create-request.ts";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";
import { LAUNCHER_CREATED_EVENT } from "../supabase/functions/_shared/keeper-step.ts";
import { mineTaxTokenSalt } from "./mine-salt.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const { flap, cipherraise } = read("../contracts/deployments/bsc-testnet.json");
const factory = read("../apps/web/src/data/price-limit.json").launcherFactory as Address;
const usd = flap.quoteUsd as Address;
const cUsd = cipherraise.confidentialQuoteToken as Address;

const file = process.env.PRIVATE_KEY_FILE;
const key = (file ? readFileSync(file, "utf8").trim() : process.env.PRIVATE_KEY) as Hex | undefined;
if (!key) throw new Error("set PRIVATE_KEY or PRIVATE_KEY_FILE to a funded BSC Testnet account");
const account = privateKeyToAccount(key);
const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const client = createPublicClient({ chain: bscTestnet, transport });
const wallet = createWalletClient({ account, chain: bscTestnet, transport });
if (await client.getChainId() !== bscTestnet.id) throw new Error("expected BSC Testnet (97)");

// One wallet can fill the smallest pool alone: its limit is the hard cap and no minimum crowd is asked for.
const terms = { ...FLAP_DEFAULTS, name: "CipherRaise price limit test", symbol: "CRPRICE", walletCap: FLAP_DEFAULTS.hardCap, minContributors: "0", saleDuration: "900" };
const amount = parseUnits(terms.minRaise, 6);
const TOP_LEVEL = 7n;

const fee = await client.readContract({ address: flap.portal, abi: parseAbi(["function SALT_LOCK_FEE() view returns (uint256)"]), functionName: "SALT_LOCK_FEE" });
if (fee > parseEther("0.02")) throw new Error(`the salt fee is ${formatEther(fee)} tBNB, more than expected`);
if (await client.getBalance({ address: account.address }) < fee + parseEther("0.003")) throw new Error(`${account.address} needs about 0.01 tBNB`);
const salt = mineTaxTokenSalt({ portal: flap.portal, tokenImpl: flap.tokenImpl }).salt;
const gasPrice = gasPriceWithFloor(await client.getGasPrice());
const { request, result } = await client.simulateContract({ ...flapRequest({ ...terms, salt }, account.address, fee, factory), account, gasPrice });
console.log(`simulation passed: raise ${result}, salt fee ${formatEther(fee)} tBNB, wallet ${account.address}`);
if (!process.argv.includes("--send")) process.exit(0);

async function confirmed(label: string, hash: Hex) {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted (${hash})`);
  console.log(`${label}: ${hash}`);
  return receipt;
}
const write = async (label: string, params: object) => confirmed(label, await wallet.writeContract({ ...params, gasPrice } as never));

const created = await confirmed("created", await wallet.writeContract(request));
const [event] = parseEventLogs({ abi: [LAUNCHER_CREATED_EVENT], logs: created.logs.filter((l) => l.address.toLowerCase() === factory.toLowerCase()) });
if (!event) throw new Error("the raise was created, but its address could not be read from the receipt");
const raise = event.args.launcher;
console.log(`raise https://cipherraise.vercel.app/raise/${raise}`);

const rate = await client.readContract({ address: cUsd, abi: parseAbi(["function rate() view returns (uint256)"]), functionName: "rate" });
const tokens = parseAbi([
  "function mint(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
]);
await write("minted test USD", { address: usd, abi: tokens, functionName: "mint", args: [account.address, amount * rate], gas: 200_000n });
await write("approved", { address: usd, abi: tokens, functionName: "approve", args: [cUsd, amount * rate], gas: 120_000n });
await write("wrapped", { address: cUsd, abi: tokens, functionName: "wrap", args: [account.address, amount * rate], gas: 1_500_000n });

const sdk = new ZamaSDK(createConfig({ chains: [zamaBscTestnet], publicClient: client, walletClient: wallet, relayers: { [bscTestnet.id]: node() } }));
try {
  const level = await sdk.encrypt({ values: [{ value: TOP_LEVEL, type: "euint8" }], contractAddress: raise, userAddress: account.address });
  await write("saved the highest price", {
    address: raise, abi: parseAbi(["function setMaxPrice(bytes32 level, bytes inputProof)"]), functionName: "setMaxPrice",
    args: [level.encryptedValues[0], level.inputProof], gas: 700_000n,
  });
  const money = await sdk.encrypt({ values: [{ value: amount, type: "euint64" }], contractAddress: cUsd, userAddress: account.address });
  await write("contributed", {
    address: cUsd, abi: tokens, functionName: "confidentialTransferAndCall",
    args: [raise, money.encryptedValues[0], money.inputProof, "0x"], gas: 4_000_000n,
  });
} finally {
  sdk.terminate();
}
const closesAt = await client.readContract({ address: raise, abi: parseAbi(["function saleDeadline() view returns (uint64)"]), functionName: "saleDeadline" });
console.log(`done. The raise closes at ${new Date(Number(closesAt) * 1000).toISOString()}, and the keeper should launch it a few minutes later.`);
process.exit(0);
