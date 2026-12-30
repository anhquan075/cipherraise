// The guest raise: one visitor starts a raise with hidden price limits, two accounts of ours join it, and the visitor
// finishes it alone (contracts/src/testnet/GuestPriceRaise.sol). BSC testnet only. The page is /guest.
//
//   tsx scripts/guest-raise.ts --build                              after a change to the contract: writes the code the /team
//                                                                   page deploys and the address it gets, which is the same
//                                                                   whoever deploys it. Run forge build --root contracts first
//   PRIVATE_KEY=0x... tsx scripts/guest-raise.ts --try              be the visitor: start, set a limit, contribute, wait for the
//                                                                   hosted keeper to launch it, claim, trade once and claim the
//                                                                   dividend. Prints no amounts.
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet as zamaBscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient, createWalletClient, encodeDeployData, getContractAddress, http, parseAbi, parseEventLogs, zeroHash, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";
import { searchTokenSalt } from "../apps/web/src/lib/flap-token.ts";
import { CREATE2_FACTORY } from "../apps/web/src/lib/guest-raise.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const recordPath = new URL("../apps/web/src/data/guest-raise.json", import.meta.url);
const { flap, cipherraise, zama } = read("../contracts/deployments/bsc-testnet.json");
const factory = read("../apps/web/src/data/price-limit.json").launcherFactory as Address;
const DAILY_LIMIT = 10n;
/** Our deployer, which also owns the older guest contract. */
const OWNER = "0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50";

if (process.argv.includes("--build")) {
  build();
  process.exit();
}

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

if (process.argv.includes("--try")) {
  await visit(read(recordPath.href).address);
} else {
  throw new Error("use --build or --try");
}

/** The deployment, and the record of it. Nothing is sent. */
function build() {
  const { bytecode } = read("../contracts/out/GuestPriceRaise.sol/GuestPriceRaise.json") as { bytecode: { object: Hex } };
  const { priced, previous, ...recorded } = read(recordPath.href);
  // Deployed by hand on 24 December 2026, with the account that may take its test BNB back.
  const older = priced ? previous : [{ address: recorded.address, fillers: recorded.fillers, priced: false }];
  const initCode = encodeDeployData({
    abi: parseAbi(["constructor(address owner, address portal, address factory, address quoteAdapter, address vaultFactory, address router, (address acl, address coprocessor, address kmsVerifier) fhe, uint256 dailyLimit)"]),
    bytecode: bytecode.object,
    args: [OWNER, flap.portal, factory, cipherraise.erc20QuoteAdapter, cipherraise.crowdTaxVaultFactory, flap.v2Router,
      { acl: zama.acl, coprocessor: zama.coprocessor, kmsVerifier: zama.kmsVerifier }, DAILY_LIMIT],
  });
  const address = getContractAddress({ opcode: "CREATE2", from: CREATE2_FACTORY, salt: zeroHash, bytecode: initCode });
  const fillers = [1n, 2n].map((nonce) => getContractAddress({ from: address, nonce }));
  const save = (url: URL, value: object) => writeFileSync(url, `${JSON.stringify(value, null, 2)}\n`);
  save(recordPath, { chainId: 97, address, fillers, dailyLimit: Number(DAILY_LIMIT), priced: true, previous: older });
  save(new URL("../apps/web/src/data/guest-deploy.json", import.meta.url), { owner: OWNER, initCode });
  console.log(`guest raise ${address}`);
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
