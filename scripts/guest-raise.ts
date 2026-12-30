// The guest raise: one visitor starts a raise with hidden price limits, two accounts of ours join it, and the visitor
// finishes it alone (contracts/src/testnet/GuestPriceRaise.sol). BSC testnet only. The page is /guest.
//
//   PRIVATE_KEY=0x... tsx scripts/guest-raise.ts --deploy [0.1]     deploy it, move over what the old one holds, fund it
//                                                                   with that much tBNB and write the record. Build first:
//                                                                   forge build --root contracts
//   PRIVATE_KEY=0x... tsx scripts/guest-raise.ts --fund 0.1         send it more tBNB. Each raise costs it Flap's fee, 0.005
//   PRIVATE_KEY=0x... tsx scripts/guest-raise.ts --try              be the visitor: start, set a limit, contribute, wait for the
//                                                                   hosted keeper to launch it, claim, trade once and claim the
//                                                                   dividend. Prints no amounts.
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet as zamaBscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, parseEventLogs, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";
import { searchTokenSalt } from "../apps/web/src/lib/flap-token.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const recordPath = new URL("../apps/web/src/data/guest-raise.json", import.meta.url);
const { flap, cipherraise, zama } = read("../contracts/deployments/bsc-testnet.json");
const factory = read("../apps/web/src/data/price-limit.json").launcherFactory as Address;
const DAILY_LIMIT = 10n;

const file = process.env.PRIVATE_KEY_FILE;
const key = (file ? readFileSync(file, "utf8").trim() : process.env.PRIVATE_KEY) as Hex | undefined;
if (!key) throw new Error("set PRIVATE_KEY or PRIVATE_KEY_FILE to a funded BSC testnet account");
const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const client = createPublicClient({ chain: bscTestnet, transport, pollingInterval: 1000 });
const account = privateKeyToAccount(key);
const wallet = createWalletClient({ account, chain: bscTestnet, transport });
if (await client.getChainId() !== bscTestnet.id) throw new Error("expected BSC testnet (97)");
const gasPrice = gasPriceWithFloor(await client.getGasPrice());

async function confirmed(hash: Hex, what: string) {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${what} reverted: ${hash}`);
  console.log(`${what}: ${hash} (${receipt.gasUsed.toLocaleString("en-US")} gas)`);
  return receipt;
}

const after = (flag: string) => process.argv[process.argv.indexOf(flag) + 1];
if (process.argv.includes("--deploy")) {
  const { priced, previous = [], ...old } = read(recordPath.href);
  if (priced) throw new Error(`a guest raise contract with hidden limits is already recorded: ${old.address}`);
  const { abi, bytecode } = read("../contracts/out/GuestPriceRaise.sol/GuestPriceRaise.json") as { abi: []; bytecode: { object: Hex } };
  const fhe = { ACLAddress: zama.acl, CoprocessorAddress: zama.coprocessor, KMSVerifierAddress: zama.kmsVerifier };
  const { contractAddress: address } = await confirmed(await wallet.deployContract({
    abi, bytecode: bytecode.object, gasPrice,
    args: [flap.portal, factory, cipherraise.erc20QuoteAdapter, cipherraise.crowdTaxVaultFactory, flap.v2Router, fhe, DAILY_LIMIT] as never,
  }), "deployed");
  const fillers = await Promise.all([0n, 1n].map((i) => client.readContract({
    address: address!, abi: parseAbi(["function fillers(uint256) view returns (address)"]), functionName: "fillers", args: [i],
  })));
  // The page goes on naming our two accounts on raises the older contract made.
  const record = { chainId: 97, address, fillers, dailyLimit: Number(DAILY_LIMIT), priced: true, previous: [{ address: old.address, fillers: old.fillers, priced: false }, ...previous] };
  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`guest raise ${address}`);
  // The page moves to the new contract, so the money in the old one moves with it.
  const guest = parseAbi(["function owner() view returns (address)", "function withdraw(address to)"]);
  if (await client.readContract({ address: old.address, abi: guest, functionName: "owner" }) === account.address) {
    await confirmed(await wallet.writeContract({ address: old.address, abi: guest, functionName: "withdraw", args: [account.address], gasPrice }), "took back what the old contract held");
  }
  await confirmed(await wallet.sendTransaction({ to: address!, value: parseEther(after("--deploy") ?? "0.1"), gasPrice }), "funded");
} else if (process.argv.includes("--fund")) {
  await confirmed(await wallet.sendTransaction({ to: read(recordPath.href).address, value: parseEther(after("--fund")), gasPrice }), "funded");
} else if (process.argv.includes("--try")) {
  await visit(read(recordPath.href).address);
} else {
  throw new Error("use --deploy, --fund <tBNB> or --try");
}

async function visit(guests: Address) {
  const abi = parseAbi([
    "event GuestRaiseStarted(address indexed guest, address indexed raise)",
    "function start(bytes32 salt) payable returns (address)", "function trade(address raise)",
  ]);
  const raiseAbi = parseAbi([
    "function state() view returns (uint8)", "function saleDeadline() view returns (uint64)",
    "function contributorCount() view returns (uint64)", "function launchedToken() view returns (address)", "function claimTo(address)",
    "function setMaxPrice(bytes32 level, bytes inputProof)", "function taxVault() view returns (address)",
  ]);
  const { salt } = searchTokenSalt(flap.portal, flap.tokenImpl, BigInt(Date.now()) * 1_000_000n, () => {});
  const { request } = await client.simulateContract({ account, address: guests, abi, functionName: "start", args: [salt], gasPrice });
  const started = await confirmed(await wallet.writeContract(request), "started");
  const raise = parseEventLogs({ abi, logs: started.logs })[0]!.args.raise;
  console.log(`raise ${raise}`);

  const cUsd = cipherraise.confidentialQuoteToken as Address;
  const sdk = new ZamaSDK(createConfig({ chains: [zamaBscTestnet], publicClient: client, walletClient: wallet, relayers: { [bscTestnet.id]: node() } }));
  // Any of the upper prices is always above what our two accounts reach alone, so this visitor buys.
  const limit = await sdk.encrypt({ values: [{ value: BigInt(randomInt(4, 8)), type: "euint8" }], contractAddress: raise, userAddress: account.address });
  await confirmed(await wallet.writeContract({
    address: raise, abi: raiseAbi, functionName: "setMaxPrice", args: [limit.encryptedValues[0]!, limit.inputProof], gas: 700_000n, gasPrice,
  }), "limit set");
  const value = BigInt(randomInt(200, 1_900)) * 1_000_000n;
  const { encryptedValues, inputProof } = await sdk.encrypt({ values: [{ value, type: "euint64" }], contractAddress: cUsd, userAddress: account.address });
  await confirmed(await wallet.writeContract({
    address: cUsd, abi: parseAbi(["function confidentialTransferAndCall(address to, bytes32 amount, bytes proof, bytes data) returns (bytes32)"]),
    functionName: "confidentialTransferAndCall", args: [raise, encryptedValues[0]!, inputProof, "0x"], gas: 4_000_000n, gasPrice,
  }), "contributed");
  const view = { address: raise, abi: raiseAbi } as const;
  const deadline = Number(await client.readContract({ ...view, functionName: "saleDeadline" }));
  console.log(`${await client.readContract({ ...view, functionName: "contributorCount" })} wallets in, ${deadline - Math.floor(Date.now() / 1000)}s left`);

  for (let state = 0, last = -1; ;) {
    state = await client.readContract({ ...view, functionName: "state" });
    const since = Math.floor(Date.now() / 1000) - deadline;
    if (state !== last) console.log(`state ${state} at ${since}s after the sale`);
    last = state;
    if (state === 2) throw new Error("the raise went to refunds");
    if (state === 4) break;
    if (since > 600) throw new Error("no launch ten minutes after the sale");
    await new Promise((done) => setTimeout(done, since < 0 ? Math.min(-since, 15) * 1000 : 3000));
  }
  console.log(`token ${await client.readContract({ ...view, functionName: "launchedToken" })}`);
  await confirmed(await wallet.writeContract({ ...view, functionName: "claimTo", args: [account.address], gas: 3_000_000n, gasPrice }), "claimed");
  await confirmed(await wallet.writeContract({ address: guests, abi, functionName: "trade", args: [raise], gas: 1_500_000n, gasPrice }), "traded");
  const vault = await client.readContract({ ...view, functionName: "taxVault" });
  await confirmed(await wallet.writeContract({ address: vault, abi: parseAbi(["function claim()"]), functionName: "claim", gas: 3_500_000n, gasPrice }), "dividend claimed");
  // The encryption worker would keep Node running.
  process.exit();
}
