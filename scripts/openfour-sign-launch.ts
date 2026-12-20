// Signs the createToken arguments an OpenFour raise needs for `launch`, as the fork Core's signer.
//   PRIVATE_KEY=0x... tsx scripts/openfour-sign-launch.ts <launcher address>
// Prints JSON { createArgs, signature, raiseAmount }. Paste createArgs and signature into the raise page ("Launch on OpenFour"),
// or send launch(createArgs, signature) yourself. The key is read from PRIVATE_KEY, used only to sign and never printed.
// It must be the key of `Core.signer` on the OpenFour fork (our deployer); the script checks that before it signs.
// The signature is bound to the launcher as the caller and to the arguments, and the arguments expire after one hour.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  decodeAbiParameters,
  encodeAbiParameters,
  encodePacked,
  http,
  isAddress,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const core = deployments.openfour.core as Address;

const launcherArg = process.argv[2];
if (!launcherArg || !isAddress(launcherArg)) throw new Error("usage: PRIVATE_KEY=0x... tsx scripts/openfour-sign-launch.ts <launcher address>");
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key) throw new Error("PRIVATE_KEY (the key of Core.signer on the OpenFour fork) is needed");
const signer = privateKeyToAccount(key);

const LAUNCHER_ABI = parseAbi([
  "function state() view returns (uint8)",
  "function revealedTotal() view returns (uint64)",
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
const CORE_ABI = parseAbi(["function signer() view returns (address)"]);
const CREATE_ARGS_TYPE = parseAbiParameters(
  "(uint256 requestId, uint256 presetId, uint256 validTimestamp, uint256 createFee, uint256 presaleQuote, bool antiSniperEnabled, address partner, (string name, string symbol, string tokenUri, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, bytes32 tokenSalt, bytes tokenParams, bytes vaultParams, bytes curveParams, bytes tradeParams, bytes migrateParams, bytes customDataParams) initParams)",
);

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
const L = launcherArg as Address;

if ((await client.getChainId()) !== 97) throw new Error("BSC_TESTNET_RPC_URL does not point at BSC Testnet (chain 97); the signed message is bound to chain 97");
const coreSigner = await client.readContract({ address: core, abi: CORE_ABI, functionName: "signer" });
if (coreSigner.toLowerCase() !== signer.address.toLowerCase()) {
  throw new Error(`this key is not Core.signer on the OpenFour fork (the signer is ${coreSigner}); a signature from it would be refused`);
}

// Only sign for a clone of our launcher implementation: a contract that merely answers these reads the right way is refused.
const implementation = deployments.openfour.launcherImplementation as Address;
const code = (await client.getCode({ address: L })) ?? "0x";
if (code.length > 2 + 2 * 80 || !code.toLowerCase().includes(implementation.slice(2).toLowerCase())) {
  throw new Error("this address is not a minimal-proxy clone of our OpenFour launcher implementation; nothing was signed");
}
const [launcherCore, launcherParamsHash] = await Promise.all([
  client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "openFourCore" }).catch(() => undefined),
  client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "paramsHash" }), // a failed read stops the script
]);
if (!launcherCore || launcherCore.toLowerCase() !== core.toLowerCase()) {
  throw new Error("this address is not an OpenFour launcher that points at the fork Core; nothing was signed");
}
// The token blobs come from the hand-made bondingV1 token; the raise committed to their hash at creation.
const template = decodeAbiParameters(
  CREATE_ARGS_TYPE,
  readFileSync(resolve(here, "fixtures/openfour-bondingV1-create-args.hex"), "utf8").trim() as Hex,
)[0];
const ip = template.initParams;
const templateHash = keccak256(
  encodeAbiParameters(parseAbiParameters("bytes, bytes, bytes, bytes, bytes, bytes"), [
    ip.tokenParams, ip.vaultParams, ip.curveParams, ip.tradeParams, ip.migrateParams, ip.customDataParams,
  ]),
);
if (launcherParamsHash !== `0x${"0".repeat(64)}` && launcherParamsHash !== templateHash) {
  throw new Error("this launcher committed to different preset blobs than the template this script holds; nothing was signed");
}
const state = await client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "state" });
if (state !== 3) throw new Error(`the launcher is in state ${state}; launch needs state 3 (Unwrapping) with the quote in hand`);
const [total, adapter, name, symbol, meta, presetId, maxSupply, saleAmount] = await Promise.all([
  client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
  client.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "quoteAdapter" }),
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
// The launcher accepts a raiseAmount between 90% and 99% of the total, and only a buy whose budget covers the curve after
// Core's fee sells it out. On the fork Core 98.9% and 99.0% sold out and 99.05% did not, so sign 98.9%: the rest of the
// budget comes back to the launcher and is returned to contributors through claimLeftoverTo.
const raiseAmount = (BigInt(total) * rate * 9890n) / 10000n;

const args = {
  ...template,
  presetId,
  requestId: BigInt(`0x${keccak256(encodePacked(["address", "uint256"], [L, BigInt(Date.now())])).slice(2, 18)}`),
  validTimestamp: BigInt(Math.floor(Date.now() / 1000) + 3600),
  initParams: { ...template.initParams, name, symbol, tokenUri: meta, maxSupply, saleAmount, raiseAmount, quoteAsset },
};
const createArgs = encodeAbiParameters(CREATE_ARGS_TYPE, [args]);
const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", 97n, L, keccak256(createArgs)]));
const signature = await signer.signMessage({ message: { raw: digest } });
console.log(JSON.stringify({ launcher: L, createArgs, signature, raiseAmount: raiseAmount.toString() }, null, 2));
