// Signs the createToken arguments an OpenFour raise needs for `launch`, as the fork Core's signer.
//   PRIVATE_KEY=0x... tsx scripts/openfour-sign-launch.ts <launcher address>
// Prints JSON { createArgs, signature, raiseAmount }. Paste createArgs and signature into the raise page ("Launch on OpenFour"),
// or send launch(createArgs, signature) yourself. The key is read from PRIVATE_KEY, used only to sign and never printed.
// It must be the key of `Core.signer` on the OpenFour fork (our deployer); the script checks that before it signs.
// The signature is bound to the launcher as the caller and to the arguments, and the arguments expire after one hour.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createPublicClient,
  decodeAbiParameters,
  encodeAbiParameters,
  encodePacked,
  http,
  isAddress,
  keccak256,
  parseAbi,
  parseAbiItem,
  parseAbiParameters,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { SEALED_PRESET_ID, blobsHash, sealedBlobs, type Blobs } from "./openfour-modules.ts";
import { poolUnits } from "../supabase/functions/_shared/keeper-decision.ts";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const core = deployments.openfour.core as Address;

const LAUNCHER_ABI = parseAbi([
  "function state() view returns (uint8)",
  "function revealedTotal() view returns (uint64)",
  "function hardCap() view returns (uint64)",
  "function quoteAdapter() view returns (address)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function meta() view returns (string)",
  "function presetId() view returns (uint256)",
  "function maxSupply() view returns (uint256)",
  "function saleAmount() view returns (uint256)",
  "function openFourCore() view returns (address)",
  "function paramsHash() view returns (bytes32)",
]);
const ADAPTER_ABI = parseAbi(["function underlyingToken() view returns (address)", "function rate() view returns (uint256)"]);
const FACTORY_ABI = parseAbi([
  "function implementation() view returns (address)",
  "function allowedQuoteAdapters(address) view returns (bool)",
]);
const LAUNCHER_CREATED_EVENT = parseAbiItem(
  "event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter)",
);
const CORE_ABI = parseAbi(["function signer() view returns (address)"]);
const CREATE_ARGS_TYPE = parseAbiParameters(
  "(uint256 requestId, uint256 presetId, uint256 validTimestamp, uint256 createFee, uint256 presaleQuote, bool antiSniperEnabled, address partner, (string name, string symbol, string tokenUri, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, bytes32 tokenSalt, bytes tokenParams, bytes vaultParams, bytes curveParams, bytes tradeParams, bytes migrateParams, bytes customDataParams) initParams)",
);

// Runtime code solady's LibClone.clone(implementation) deploys (44 bytes, as on the factory's run-7 launcher).
export function cloneRuntimeCode(implementation: Address): Hex {
  return `0x3d3d3d3d363d3d37363d73${implementation.slice(2).toLowerCase()}5af43d3d93803e602a57fd5bf3`;
}

// Public BSC testnet RPCs reject wider getLogs ranges (see keeper.ts).
const LOG_WINDOW = 10_000n;
const LOG_CONCURRENCY = 4;

type LauncherClient = Pick<PublicClient, "getCode" | "readContract" | "getLogs" | "getBlockNumber">;
export interface LauncherOrigin {
  implementation: Address;
  factory: Address;
  factoryBlock: bigint;
  wbnb: Address;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const signingOrigins: LauncherOrigin[] = [
  deployments.openfour,
  deployments.openfour.previousFactories.openfour_v1_4_0,
  deployments.openfour.previousFactories.openfour_v1_3_0,
  deployments.openfour.previousFactories.openfour_v1_2_0,
  deployments.openfour.previousFactories.openfour_v1_1_0,
].filter(Boolean).map(record => ({
  implementation: record.launcherImplementation,
  factory: record.launcherFactory,
  factoryBlock: BigInt(record.blockNumber),
  wbnb: deployments.flap.wbnb,
}));

// Prove the launcher came from our factory before any value it reports is trusted. Returns the quote adapter it was
// created with, which the factory allows and which unwraps to WBNB.
export async function verifyFactoryLauncher(client: LauncherClient, launcher: Address, expected?: LauncherOrigin): Promise<Address> {
  const code = (await client.getCode({ address: launcher })) ?? "0x";
  const origins = expected ? [expected] : signingOrigins;
  const origin = origins.find(candidate => code.toLowerCase() === cloneRuntimeCode(candidate.implementation));
  if (!origin) {
    throw new Error("this address is not a LibClone clone of our OpenFour launcher implementation; nothing was signed");
  }
  const factoryImplementation = await client.readContract({ address: origin.factory, abi: FACTORY_ABI, functionName: "implementation" });
  if (!same(factoryImplementation, origin.implementation)) {
    throw new Error("the deployed launcher factory does not use the recorded implementation; nothing was signed");
  }
  const head = await client.getBlockNumber();
  const windows: { from: bigint; to: bigint }[] = [];
  for (let to = head; to >= origin.factoryBlock; to -= LOG_WINDOW) {
    const from = to - LOG_WINDOW + 1n > origin.factoryBlock ? to - LOG_WINDOW + 1n : origin.factoryBlock;
    windows.push({ from, to });
    if (from === origin.factoryBlock) break;
  }
  let createdWith: Address | undefined;
  const unread: string[] = [];
  for (let i = 0; i < windows.length && !createdWith; i += LOG_CONCURRENCY) {
    const slice = windows.slice(i, i + LOG_CONCURRENCY);
    const batch = await Promise.allSettled(
      slice.map(({ from, to }) =>
        client.getLogs({ address: origin.factory, event: LAUNCHER_CREATED_EVENT, args: { launcher }, fromBlock: from, toBlock: to }),
      ),
    );
    batch.forEach((r, j) => r.status === "rejected" && unread.push(`${slice[j].from}-${slice[j].to}`));
    const logs = batch.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    const log = logs.find((l) => same(l.address, origin.factory) && l.args.launcher && same(l.args.launcher, launcher));
    createdWith = log?.args.quoteAdapter as Address | undefined;
  }
  if (!createdWith && unread.length) {
    throw new Error(
      `the RPC could not return factory logs for blocks ${unread.join(", ")}, so this launcher's creation was not found; ` +
        "set BSC_TESTNET_RPC_URL to an archive RPC and retry. Nothing was signed",
    );
  }
  if (!createdWith) throw new Error("our launcher factory never emitted OpenFourLauncherCreated for this address; nothing was signed");
  const [adapter, allowed] = await Promise.all([
    client.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "quoteAdapter" }),
    client.readContract({ address: origin.factory, abi: FACTORY_ABI, functionName: "allowedQuoteAdapters", args: [createdWith] }),
  ]);
  if (!same(adapter, createdWith) || !allowed) {
    throw new Error("the launcher's quote adapter is not one the factory allows; nothing was signed");
  }
  const underlying = await client.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "underlyingToken" });
  if (!same(underlying, origin.wbnb)) throw new Error("the launcher's quote adapter does not unwrap to WBNB; nothing was signed");
  return adapter;
}

/**
 * The curve target to sign, in wei. The launcher accepts 90% to 99% of its budget, and only a buy whose budget covers
 * the curve after Core's fee sells it out. On the fork Core 98.9% and 99.0% sold out and 99.05% did not, so sign 98.9%:
 * the rest comes back to the launcher and goes to contributors through claimLeftoverTo. The budget is at most the hard cap.
 */
export const raiseAmountFor = (total: bigint, hardCap: bigint, rate: bigint) => (poolUnits(total, hardCap) * rate * 9890n) / 10000n;

/**
 * The token settings to sign: the hand-made template's, or our modules' settings for exactly this launcher. The raise
 * committed to their hash at creation, and Core reads them by preset, so both have to match.
 */
export function presetFor(raise: {
  launcher: Address; factory: Address; presetId: bigint; paramsHash: Hex; standard: { presetId: bigint; blobs: Blobs };
}): Blobs {
  const { launcher, factory, presetId, paramsHash, standard } = raise;
  const blobs = presetId === SEALED_PRESET_ID ? sealedBlobs(launcher, factory) : presetId === standard.presetId ? standard.blobs : null;
  if (!blobs || blobsHash(blobs) !== paramsHash) {
    throw new Error("this launcher committed to different preset settings than the ones this script holds; nothing was signed");
  }
  return blobs;
}

async function main() {
  const launcherArg = process.argv[2];
  if (!launcherArg || !isAddress(launcherArg)) throw new Error("usage: PRIVATE_KEY=0x... tsx scripts/openfour-sign-launch.ts <launcher address>");
  const key = process.env.PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("PRIVATE_KEY (the key of Core.signer on the OpenFour fork) is needed");
  const signer = privateKeyToAccount(key);

  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
  const L = launcherArg as Address;

  if ((await client.getChainId()) !== 97) throw new Error("BSC_TESTNET_RPC_URL does not point at BSC Testnet (chain 97); the signed message is bound to chain 97");
  const coreSigner = await client.readContract({ address: core, abi: CORE_ABI, functionName: "signer" });
  if (coreSigner.toLowerCase() !== signer.address.toLowerCase()) {
    throw new Error(`this key is not Core.signer on the OpenFour fork (the signer is ${coreSigner}); a signature from it would be refused`);
  }

  // Only sign for a launcher our factory created: a contract that merely answers these reads the right way is refused.
  const adapter = await verifyFactoryLauncher(client, L);
  const [launcherCore, launcherParamsHash] = await Promise.all([
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "openFourCore" }).catch(() => undefined),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "paramsHash" }), // a failed read stops the script
  ]);
  if (!launcherCore || launcherCore.toLowerCase() !== core.toLowerCase()) {
    throw new Error("this address is not an OpenFour launcher that points at the fork Core; nothing was signed");
  }
  // The standard preset's settings come from the hand-made bondingV1 token.
  const template = decodeAbiParameters(
    CREATE_ARGS_TYPE,
    readFileSync(resolve(here, "fixtures/openfour-bondingV1-create-args.hex"), "utf8").trim() as Hex,
  )[0];
  const state = await client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "state" });
  if (state !== 3) throw new Error(`the launcher is in state ${state}; launch needs state 3 (Unwrapping) with the quote in hand`);
  const [total, hardCap, name, symbol, meta, presetId, maxSupply, saleAmount] = await Promise.all([
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "hardCap" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "name" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "symbol" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "meta" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "presetId" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "maxSupply" }),
    client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "saleAmount" }),
  ]);
  const [quoteAsset, rate] = await Promise.all([
    client.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
    client.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "rate" }),
  ]);
  const code = (await client.getCode({ address: L })) ?? "0x";
  const { factory } = signingOrigins.find(o => code.toLowerCase() === cloneRuntimeCode(o.implementation))!; // verified above
  const { tokenParams, vaultParams, curveParams, tradeParams, migrateParams, customDataParams } = template.initParams;
  const blobs = presetFor({
    launcher: L, factory, presetId, paramsHash: launcherParamsHash,
    standard: { presetId: template.presetId, blobs: { tokenParams, vaultParams, curveParams, tradeParams, migrateParams, customDataParams } },
  });
  const raiseAmount = raiseAmountFor(BigInt(total), BigInt(hardCap), rate);

  const args = {
    ...template,
    presetId,
    requestId: BigInt(`0x${keccak256(encodePacked(["address", "uint256"], [L, BigInt(Date.now())])).slice(2, 18)}`),
    validTimestamp: BigInt(Math.floor(Date.now() / 1000) + 3600),
    initParams: { ...template.initParams, ...blobs, name, symbol, tokenUri: meta, maxSupply, saleAmount, raiseAmount, quoteAsset },
  };
  const createArgs = encodeAbiParameters(CREATE_ARGS_TYPE, [args]);
  const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", 97n, L, keccak256(createArgs)]));
  const signature = await signer.signMessage({ message: { raw: digest } });
  console.log(JSON.stringify({ launcher: L, createArgs, signature, raiseAmount: raiseAmount.toString() }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
