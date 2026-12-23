// Creates the raise that visitors can join on BSC Testnet (chain 97), and records it for the web app.
//
//   PRIVATE_KEY=0x... tsx scripts/open-raise.ts          simulate only, sends nothing
//   PRIVATE_KEY=0x... tsx scripts/open-raise.ts --send   create it and write apps/web/src/data/open-raise.json
//   PRIVATE_KEY=0x... tsx scripts/open-raise.ts --practice
//                                                        create one with the same terms that closes after 30 minutes, for
//                                                        apps/web/e2e-live/visitor.spec.ts. It leaves the record alone.
//
// It refuses to send while the recorded raise is still open. Add --replace to move to a new raise early, for example on a
// newer factory. That works only if nobody has contributed yet; then update the links in apps/web/vercel.json. No amounts are involved: contributions come from visitors.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient, createWalletClient, encodeAbiParameters, formatEther, http, parseAbi, parseEther, parseEventLogs,
  zeroAddress, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { FLAP_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { openRaiseTerms } from "./evidence-terms.ts";
import { gasPriceWithFloor } from "../supabase/functions/_shared/keeper-decision.ts";
import { mineTaxTokenSalt } from "./mine-salt.ts";

const here = dirname(fileURLToPath(import.meta.url));
const recordPath = resolve(here, "../apps/web/src/data/open-raise.json");
const { flap, cipherraise } = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const portal = flap.portal as Address;
const factory = cipherraise.launcherFactory as Address;

const PORTAL_ABI = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
]);
const FACTORY_ABI = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);
const LAUNCHER_ABI = parseAbi([
  "function saleDeadline() view returns (uint64)", "function state() view returns (uint8)", "function version() view returns (string)",
  "function contributorCount() view returns (uint64)",
]);

const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key) throw new Error("set PRIVATE_KEY to a funded BSC testnet account");
const transport = http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const client = createPublicClient({ chain: bscTestnet, transport });
const wallet = createWalletClient({ account: privateKeyToAccount(key), chain: bscTestnet, transport });
if (await client.getChainId() !== bscTestnet.id) throw new Error("expected BSC testnet (97)");

const practice = process.argv.includes("--practice");
const send = practice || process.argv.includes("--send");
let replaces: Address[] = [];
if (send && !practice && existsSync(recordPath)) {
  const { launcher, closesAt, replaces: earlier = [] } = JSON.parse(readFileSync(recordPath, "utf8")) as {
    launcher: Address; closesAt: number; replaces?: Address[];
  };
  if (closesAt * 1000 > Date.now()) {
    if (!process.argv.includes("--replace")) throw new Error("the recorded raise is still open");
    if (await client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "contributorCount" })) {
      throw new Error("someone has contributed to the recorded raise, so it stays");
    }
    replaces = [...earlier, launcher];
  }
}

const fee = await client.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
if (fee > parseEther("0.02")) throw new Error(`the salt fee is ${formatEther(fee)} tBNB, more than expected`);
const name = practice ? "CipherRaise practice" : "CipherRaise Open";
const symbol = practice ? "EVPRAC" : "CROPEN";
const data = encodeAbiParameters(FLAP_RAISE_CONFIG, [{
  ...openRaiseTerms, ...(practice && { saleDuration: 30 * 60 }), name, symbol, meta: "ipfs://cipherraise-open-raise", salt: mineTaxTokenSalt({ portal, tokenImpl: flap.tokenImpl }).salt,
  quoteAdapter: cipherraise.erc20QuoteAdapter, vaultFactory: cipherraise.crowdTaxVaultFactory, auditor: zeroAddress,
  creatorBps: 0, vestingDuration: 0,
}]);
const { request, result } = await client.simulateContract({
  account: wallet.account, address: portal, abi: PORTAL_ABI, functionName: "newLauncher", args: [factory, data],
  value: fee, gas: 1_800_000n, gasPrice: gasPriceWithFloor(await client.getGasPrice()),
});
console.log(`simulation passed: launcher ${result}, salt fee ${formatEther(fee)} tBNB`);

if (send) {
  const createTx = await wallet.writeContract(request);
  console.log(`sent ${createTx}`);
  const receipt = await client.waitForTransactionReceipt({ hash: createTx });
  if (receipt.status !== "success") throw new Error("the transaction reverted");
  const [created] = parseEventLogs({ abi: FACTORY_ABI, logs: receipt.logs.filter((log) => log.address.toLowerCase() === factory.toLowerCase()) });
  if (!created) throw new Error("ConfidentialLauncherCreated event not found");
  const address = created.args.launcher;
  const [closesAt, version] = await Promise.all([
    client.readContract({ address, abi: LAUNCHER_ABI, functionName: "saleDeadline" }),
    client.readContract({ address, abi: LAUNCHER_ABI, functionName: "version" }),
  ]);
  if (!practice) writeFileSync(recordPath, `${JSON.stringify({
    launcher: address, name, symbol, version, createTx, blockNumber: Number(receipt.blockNumber), closesAt: Number(closesAt),
    minRaise: openRaiseTerms.minRaise.toString(), minContributors: openRaiseTerms.minContributors, replaces,
  }, null, 2)}\n`);
  console.log(`open until ${new Date(Number(closesAt) * 1000).toISOString()} at ${address}`);
}
