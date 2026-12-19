// Live rehearsal for the keeper and the auditor view on BSC Testnet (chain 97).
//
//   setup  : create a raise that names an auditor, fund two wallets, make two encrypted contributions, stop.
//            The keeper then has to take it from Open to Launched with nobody else sending a transaction.
//   verify : after the launch, check that the auditor wallet can decrypt both contributions, that they add up to the
//            public total, and that a wallet which is neither contributor nor auditor is refused.
//
// Usage (PRIVATE_KEY is a funded testnet key; it is the creator, the auditor and the first contributor):
//   PRIVATE_KEY=0x... tsx scripts/keeper-live-raise.ts setup  <state.json>
//   PRIVATE_KEY=0x... tsx scripts/keeper-live-raise.ts verify <state.json>
//
// Contribution amounts are random per run and are never printed or written anywhere: `verify` proves the decrypt
// works by checking that the two decrypted amounts add up to the total the raise published. Bob is a throwaway wallet
// funded with a little gas; his key is not saved, so anything left on it is abandoned on purpose.
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  getContractAddress,
  http,
  keccak256,
  parseAbi,
  parseAbiParameters,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { gasPriceWithFloor } from "./keeper-decision.ts";

const deployments = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../contracts/deployments/bsc-testnet.json"), "utf8"),
);
const portal = deployments.flap.portal as Address;
const tokenImpl = deployments.flap.tokenImpl as Address;
const quoteUsd = deployments.flap.quoteUsd as Address;
const cUsd = deployments.cipherraise.confidentialQuoteToken as Address;
const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter as Address;
const vaultFactory = deployments.cipherraise.crowdTaxVaultFactory as Address;
const factory = deployments.cipherraise.launcherFactory as Address;

const PORTAL_ABI = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
]);
const FACTORY_ABI = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);
const LAUNCHER_ABI = parseAbi([
  "function version() view returns (string)",
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function auditor() view returns (address)",
  "function contributions(address) view returns (bytes32)",
  "function launchedToken() view returns (address)",
  "function revealedTotal() view returns (uint64)",
]);
const USD_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);
const CQUOTE_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
]);

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const chain = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
} as const;
const publicClient = createPublicClient({ chain, transport: http(rpc) });

function sdkFor(walletClient: ReturnType<typeof createWalletClient>) {
  return new ZamaSDK(
    createConfig({ chains: [bscTestnet], publicClient, walletClient, relayers: { [bscTestnet.id]: node() } }),
  );
}

function mineTaxTokenSalt(): { salt: Hex; predictedToken: Address } {
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = BigInt(Date.now()) * 1_000_000n;
  for (let i = 0n; ; i++) {
    const salt = keccak256(toHex(seedBase + i));
    const predictedToken = getContractAddress({ opcode: "CREATE2", from: portal, salt, bytecodeHash });
    if (predictedToken.toLowerCase().endsWith("7777")) return { salt, predictedToken };
  }
}

async function setup(statePath: string, pk: Hex) {
  const alice = privateKeyToAccount(pk);
  const bob = privateKeyToAccount(generatePrivateKey());
  const aliceWallet = createWalletClient({ account: alice, chain, transport: http(rpc) });
  const bobWallet = createWalletClient({ account: bob, chain, transport: http(rpc) });
  const sdkAlice = sdkFor(aliceWallet);
  const sdkBob = sdkFor(bobWallet);

  const send = async (label: string, wallet: typeof aliceWallet, params: Parameters<typeof aliceWallet.writeContract>[0]) => {
    const gasPrice = gasPriceWithFloor(await publicClient.getGasPrice());
    const hash = await wallet.writeContract({ ...params, gasPrice } as never);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${label} reverted (tx=${hash})`);
    console.log(`[tx OK] ${label}: ${hash} (gas=${receipt.gasUsed})`);
    return receipt;
  };

  const fundHash = await aliceWallet.sendTransaction({
    to: bob.address,
    value: parseEther("0.004"),
    gasPrice: gasPriceWithFloor(await publicClient.getGasPrice()),
  });
  const fundReceipt = await publicClient.waitForTransactionReceipt({ hash: fundHash });
  if (fundReceipt.status !== "success") throw new Error(`fundBobGas reverted (tx=${fundHash})`);
  console.log(`[tx OK] fundBobGas: ${fundHash}`);

  const saltLockFee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
  const { salt, predictedToken } = mineTaxTokenSalt();
  console.log("mined 0x7777 salt; predicted token", predictedToken);

  // Same limits as the recorded runs: floor 2,000, cap 3,000, per-wallet 1,500. The auditor is named at creation.
  const cfg = encodeAbiParameters(
    parseAbiParameters(
      "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration)",
    ),
    [
      {
        name: "CipherRaiseKeeperRun",
        symbol: "CRKEEP",
        meta: "ipfs://cipherraise-keeper-rehearsal",
        salt,
        minRaise: 2_000_000_000n,
        hardCap: 3_000_000_000n,
        walletCap: 1_500_000_000n,
        saleDuration: 900, // long enough that the setup transactions cannot outrun the sale
        quoteAdapter,
        vaultFactory,
        auditor: alice.address,
        creatorBps: 0,
        vestingDuration: 0,
      },
    ],
  );
  const created = await send("newLauncher", aliceWallet, {
    address: portal,
    abi: PORTAL_ABI,
    functionName: "newLauncher",
    args: [factory, cfg],
    value: saltLockFee,
    gas: 1_800_000n,
  } as never);
  let launcher: Address | undefined;
  for (const log of created.logs) {
    if (log.address.toLowerCase() !== factory.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: FACTORY_ABI, data: log.data, topics: log.topics });
      if (d.eventName === "ConfidentialLauncherCreated") launcher = d.args.launcher;
    } catch {
      /* other event */
    }
  }
  if (!launcher) throw new Error("ConfidentialLauncherCreated event not found");
  const [version, deadline, auditor] = await Promise.all([
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "version" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "saleDeadline" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "auditor" }),
  ]);
  if (auditor.toLowerCase() !== alice.address.toLowerCase()) throw new Error(`auditor on chain is ${auditor}`);
  console.log(`launcher ${launcher} ${version} saleDeadline ${deadline} auditor ${auditor}`);

  // Fund and wrap. Wrapped amounts are public and deliberately larger than what is contributed.
  for (const [who, wallet, amount] of [
    ["alice", aliceWallet, parseEther("1500")],
    ["bob", bobWallet, parseEther("1100")],
  ] as const) {
    const addr = wallet.account!.address;
    await send(`${who}Mint`, wallet, { address: quoteUsd, abi: USD_ABI, functionName: "mint", args: [addr, amount], gas: 200_000n });
    await send(`${who}Approve`, wallet, { address: quoteUsd, abi: USD_ABI, functionName: "approve", args: [cUsd, amount], gas: 100_000n });
    await send(`${who}Wrap`, wallet, { address: cUsd, abi: CQUOTE_ABI, functionName: "wrap", args: [addr, amount], gas: 1_500_000n });
  }

  // Two random contributions whose sum clears the 2,000 floor (6 decimals), each under the 1,500 wallet cap.
  // Alice: 1,100 to 1,450. Bob: what is left to 2,000, plus a random 50 to 300. Nothing below is printed or stored.
  const aliceUnits = BigInt(randomInt(1_100, 1_451)) * 1_000_000n + BigInt(randomInt(0, 1_000_000));
  const bobUnits = 2_000_000_000n - aliceUnits + BigInt(randomInt(50, 301)) * 1_000_000n;
  for (const [who, wallet, sdk, units] of [
    ["alice", aliceWallet, sdkAlice, aliceUnits],
    ["bob", bobWallet, sdkBob, bobUnits],
  ] as const) {
    const enc = await sdk.encrypt({
      values: [{ value: units, type: "euint64" }],
      contractAddress: cUsd,
      userAddress: wallet.account!.address,
    });
    await send(`${who}Contribute`, wallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialTransferAndCall",
      args: [launcher, enc.encryptedValues[0], enc.inputProof, "0x"],
      gas: 3_500_000n,
    });
  }

  writeFileSync(statePath, JSON.stringify({ launcher, auditor: alice.address, bob: bob.address, saleDeadline: deadline.toString() }, null, 2));
  console.log(`state written to ${statePath}. Now run the keeper against ${launcher}.`);
  sdkAlice.terminate();
  sdkBob.terminate();
}

async function verify(statePath: string, pk: Hex) {
  const state = JSON.parse(readFileSync(statePath, "utf8")) as { launcher: Address; auditor: Address; bob: Address };
  const alice = privateKeyToAccount(pk);
  if (alice.address.toLowerCase() !== state.auditor.toLowerCase()) throw new Error("PRIVATE_KEY is not the auditor of this raise");

  const status = Number(await publicClient.readContract({ address: state.launcher, abi: LAUNCHER_ABI, functionName: "state" }));
  console.log(`raise state ${status} (4 = Launched)`);
  if (status !== 4) throw new Error("raise is not launched yet");
  console.log("launched token", await publicClient.readContract({ address: state.launcher, abi: LAUNCHER_ABI, functionName: "launchedToken" }));

  const readHandle = (who: Address) =>
    publicClient.readContract({
      address: state.launcher,
      abi: LAUNCHER_ABI,
      functionName: "contributions",
      args: [who],
    }) as Promise<Hex>;
  const [aliceHandle, bobHandle, revealedTotal] = await Promise.all([
    readHandle(alice.address),
    readHandle(state.bob),
    publicClient.readContract({ address: state.launcher, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
  ]);

  // 1. The auditor decrypts both wallets' contributions. Only whether they add up to the public total is printed.
  const aliceSdk = sdkFor(createWalletClient({ account: alice, chain, transport: http(rpc) }));
  const values = await aliceSdk.decryption.decryptValues([
    { encryptedValue: aliceHandle, contractAddress: state.launcher },
    { encryptedValue: bobHandle, contractAddress: state.launcher },
  ]);
  const sum = BigInt(values[aliceHandle] ?? 0n) + BigInt(values[bobHandle] ?? 0n);
  const sumMatches = sum === BigInt(revealedTotal);
  console.log(`[auditor] decrypted both contributions; they add up to the public total: ${sumMatches}`);
  if (!sumMatches) process.exitCode = 1;
  aliceSdk.terminate();

  // 2. A wallet that is neither the contributor nor the auditor is refused. Only the access-control refusal counts:
  // a timeout or relayer outage must not pass for "refused".
  const stranger = privateKeyToAccount(generatePrivateKey());
  const strangerSdk = sdkFor(createWalletClient({ account: stranger, chain, transport: http(rpc) }));
  try {
    await strangerSdk.decryption.decryptValues([{ encryptedValue: bobHandle, contractAddress: state.launcher }]);
    console.log("[stranger] SECURITY FAILURE: a non-auditor decrypted Bob's contribution");
    process.exitCode = 1;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/not entitled to decrypt/i.test(message)) {
      console.log("[stranger] refused by access control, as expected");
    } else {
      console.log(`[stranger] INCONCLUSIVE: failed for another reason (${message.slice(0, 160)})`);
      process.exitCode = 1;
    }
  }
  strangerSdk.terminate();
}

const [mode, statePath] = process.argv.slice(2);
const pk = process.env.PRIVATE_KEY as Hex | undefined;
if (!pk || !statePath || (mode !== "setup" && mode !== "verify")) {
  console.error("usage: PRIVATE_KEY=0x... tsx scripts/keeper-live-raise.ts <setup|verify> <state.json>");
  process.exit(2);
}
(mode === "setup" ? setup : verify)(statePath, pk as Hex)
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
