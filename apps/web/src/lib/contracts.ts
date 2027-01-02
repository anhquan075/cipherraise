import deploymentsJson from "../data/bsc-testnet.json" with { type: "json" };
import { parseAbi, type Address, type Hex } from "viem";

export const DEPLOYMENTS = deploymentsJson;

export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_TESTNET_RPC =
  import.meta.env?.VITE_BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
export const BSC_MAINNET_RPC = "https://bsc-rpc.publicnode.com";
export const PORTAL_ADDRESS = deploymentsJson.flap.portal as Address;
export const TOKEN_IMPL_ADDRESS = deploymentsJson.flap.tokenImpl as Address;
export const QUOTE_USD_ADDRESS = deploymentsJson.flap.quoteUsd as Address;
export const ROUTER_ADDRESS = deploymentsJson.flap.v2Router as Address;
export const WBNB_ADDRESS = deploymentsJson.flap.wbnb as Address;
export const CUSD_ADDRESS = deploymentsJson.cipherraise.confidentialQuoteToken as Address;
export const CWBNB_ADDRESS = deploymentsJson.cipherraise.confidentialWbnbToken as Address;
export const ERC20_ADAPTER_ADDRESS = deploymentsJson.cipherraise.erc20QuoteAdapter as Address;
export const NATIVE_ADAPTER_ADDRESS = deploymentsJson.cipherraise.nativeQuoteAdapter as Address;
export const LAUNCHER_FACTORY_ADDRESS = deploymentsJson.cipherraise.launcherFactory as Address;
export const VAULT_FACTORY_ADDRESS = deploymentsJson.cipherraise.crowdTaxVaultFactory as Address;

export const RAISE_STATE_LABELS = ["Open", "Closing", "Refunding", "Unwrapping", "Launched", "CheckingCrowd"] as const;

export function addressUrl(addr: string, chainId: 97 | 56 = 97): string {
  return chainId === 56
    ? `https://bscscan.com/address/${addr}`
    : `https://testnet.bscscan.com/address/${addr}`;
}

export const tokenUrl = (token: string) => `https://testnet.bscscan.com/token/${token}`;

export function txUrl(hash: string, chainId: 97 | 56 = 97): string {
  return chainId === 56
    ? `https://bscscan.com/tx/${hash}`
    : `https://testnet.bscscan.com/tx/${hash}`;
}

export function shortHex(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head + 2)}...${value.slice(-tail)}`;
}

export const PORTAL_ABI = parseAbi([
  "function version() view returns (string)",
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function featureFlags() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
  "function getLaunchVault(address token) view returns (address vault, address vaultFactory)",
  "function launcherFactoryMultiplier(address factory) view returns (bool enabled, uint16 multiplierBps)",
  "function getLauncher(address launcher) view returns ((address launcherFactory) record)",
]);

export const LAUNCHER_FACTORY_ABI = parseAbi([
  "function factorySpecVersion() view returns (string)",
  "function allowedVaultFactory() view returns (address)",
  "function allowedQuoteAdapters(address) view returns (bool)",
  "function launcherDataSchema() view returns ((string description, (string name, string fieldType, string description, uint8 decimals)[] fields, bool isArray))",
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);

export const VAULT_FACTORY_ABI = parseAbi([
  "function factorySpecVersion() view returns (string)",
  "function isQuoteTokenSupported(address quoteToken) view returns (bool)",
  "function vaultForToken(address token) view returns (address)",
]);

export const LAUNCHER_ABI = parseAbi([
  "function version() view returns (string)",
  "function guardian() view returns (address)",
  "function hub() view returns (address)",
  "function description() view returns (string)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function meta() view returns (string)",
  "function creator() view returns (address)",
  "function quoteAdapter() view returns (address)",
  "function cQuote() view returns (address)",
  "function vaultFactory() view returns (address)",
  "function auditor() view returns (address)",
  "function state() view returns (uint8)",
  "function saleDeadline() view returns (uint64)",
  "function closedAt() view returns (uint64)",
  "function finalizedAt() view returns (uint64)",
  "function CLOSE_TIMEOUT() view returns (uint64)",
  "function ABORT_LAUNCH_DELAY() view returns (uint64)",
  "function minRaise() view returns (uint64)",
  "function hardCap() view returns (uint64)",
  "function walletCap() view returns (uint64)",
  "function minContributors() view returns (uint16)",
  "function minCountedUnit() view returns (uint64)",
  "function crowdFailed() view returns (bool)",
  "function nonzeroCount() view returns (bytes32)",
  "function contributorCount() view returns (uint64)",
  "function totalRaised() view returns (bytes32)",
  "function revealedTotal() view returns (uint64)",
  "function unwrapRequestId() view returns (bytes32)",
  "function launchedToken() view returns (address)",
  "function launchedPool() view returns (address)",
  "function shareToken() view returns (address)",
  "function taxVault() view returns (address)",
  "function reservedUnits() view returns (uint64)",
  "function vestingWallet() view returns (address)",
  "function creatorBps() view returns (uint16)",
  "function vestingDuration() view returns (uint32)",
  "function creatorTranche() view returns (uint256)",
  "function contributions(address) view returns (bytes32)",
  "function claimed(address) view returns (bool)",
  "function refunded(address) view returns (bool)",
  "function claimNonces(address) view returns (uint256)",
  "function close()",
  "function confirmCrowd(uint64 plainCount, bytes decryptionProof)",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function launch()",
  "function abortLaunch()",
  "function abortStalledClose()",
  "function claim()",
  "function claimTo(address recipient)",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
  "function refund()",
]);

/** What a raise with hidden price limits adds to, or changes from, `LAUNCHER_ABI`. */
export const PRICE_LAUNCHER_ABI = parseAbi([
  "function clearingLevel() view returns (uint8)",
  "function openedLevel() view returns (bytes32)",
  "function openedDemand() view returns (bytes32)",
  "function poolUnits() view returns (uint64)",
  "function maxLevel(address) view returns (bytes32)",
  "function hasContributed(address contributor) view returns (bool)",
  "function setMaxPrice(bytes32 level, bytes inputProof)",
  "function finalize(uint8 level, uint64 demandUnits, bytes decryptionProof)",
]);

/** Admits wallets to raises with a private list. See docs/private-whitelist.md. */
export const PRIVATE_WHITELIST_ABI = parseAbi([
  "function rootOf(address raise) view returns (uint256)",
  "function isAdmitted(address raise, address wallet) view returns (bool)",
  "function nullifierUsed(address raise, uint256 nullifier) view returns (bool)",
  "function join(address raise, address wallet, uint256 nullifier, uint256[8] points)",
  "error NoList()",
  "error InvalidProof()",
  "error MemberAlreadyJoined()",
  "error WalletAlreadyJoined()",
]);

/** OpenZeppelin VestingWallet, which holds the creator share. `release(address)` is the ERC-20 overload; `release()` pays out BNB. */
export const VESTING_WALLET_ABI = parseAbi([
  "function owner() view returns (address)",
  "function start() view returns (uint256)",
  "function duration() view returns (uint256)",
  "function released(address token) view returns (uint256)",
  "function releasable(address token) view returns (uint256)",
  "function release(address token)",
]);

export const VAULT_ABI = parseAbi([
  "function version() view returns (string)",
  "function description() view returns (string)",
  "function taxToken() view returns (address)",
  "function launcher() view returns (address)",
  "function quoteToken() view returns (address)",
  "function quoteAdapter() view returns (address)",
  "function cQuote() view returns (address)",
  "function revealedTotal() view returns (uint64)",
  "function totalRevenueSynced() view returns (uint256)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function claimedTax(address) view returns (bytes32)",
  "function claimNonces(address) view returns (uint256)",
  "function vaultUISchema() view returns ((string vaultType, string description, (string name, string description, (string name, string fieldType, string description, uint8 decimals)[] inputs, (string name, string fieldType, string description, uint8 decimals)[] outputs, (string tokenType, string amountFieldName)[] approvals, bool isInputArray, bool isOutputArray, bool isWriteMethod)[] methods))",
  "function syncRevenue() returns (uint64)",
  "function claim()",
  "function claimTo(address recipient)",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
]);

export const ADAPTER_ABI = parseAbi([
  "function portalQuoteToken() view returns (address)",
  "function underlyingToken() view returns (address)",
  "function confidentialQuoteToken() view returns (address)",
  "function rate() view returns (uint256)",
  "function isNative() view returns (bool)",
]);

export const CQUOTE_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function underlying() view returns (address)",
  "function rate() view returns (uint256)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function confidentialTotalSupply() view returns (bytes32)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function unwrap(address from, address to, uint64 amount) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "function cancelUnwrap(bytes32 unwrapRequestId)",
  "function unwrapCancelled(bytes32 unwrapRequestId) view returns (bool)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
]);

export const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function mint(address to, uint256 amount)",
]);

export const WBNB_ABI = parseAbi([
  "function deposit() payable",
  "function withdraw(uint256 wad)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

export interface LauncherFieldSchema {
  name: string;
  fieldType: string;
  description: string;
  decimals: number;
}

export const FALLBACK_LAUNCHER_SCHEMA: LauncherFieldSchema[] = [
  { name: "name", fieldType: "string", description: "Token name", decimals: 0 },
  { name: "symbol", fieldType: "string", description: "Token symbol", decimals: 0 },
  { name: "meta", fieldType: "string", description: "Metadata URI", decimals: 0 },
  { name: "salt", fieldType: "bytes32", description: "Mined CREATE2 salt ending in 0x7777", decimals: 0 },
  { name: "minRaise", fieldType: "uint64", description: "Minimum raise in cQUOTE (6 decimals)", decimals: 6 },
  { name: "hardCap", fieldType: "uint64", description: "Maximum raise cap in cQUOTE (6 decimals)", decimals: 6 },
  { name: "walletCap", fieldType: "uint64", description: "Per-wallet limit in cQUOTE (6 decimals)", decimals: 6 },
  { name: "saleDuration", fieldType: "uint32", description: "Raise duration in seconds", decimals: 0 },
  { name: "quoteAdapter", fieldType: "address", description: "Whitelisted IQuoteAdapter address", decimals: 0 },
  { name: "vaultFactory", fieldType: "address", description: "Optional CrowdTaxVaultFactory", decimals: 0 },
  { name: "auditor", fieldType: "address", description: "Optional auditor wallet that can decrypt each wallet's credited amount, never shares or dividends. Contributors see it before they send, and it is final once the raise is created. Zero for none.", decimals: 0 },
  { name: "creatorBps", fieldType: "uint16", description: "Creator share of the distributed supply in basis points (0 to 2000), public and vested. 0 for none.", decimals: 0 },
  { name: "vestingDuration", fieldType: "uint32", description: "Vesting length of the creator share in seconds (30 days to 4 years). 0 when there is no creator share.", decimals: 0 },
  { name: "minContributors", fieldType: "uint16", description: "Minimum contributing wallets for the raise to succeed (0 for no minimum)", decimals: 0 },
];

/** The live end-to-end runs and the source verification of the current deployment. The 18 Dec v2.0.0 run is kept under `previousDeployments`. */
export const EVIDENCE_DEPLOYMENT = deploymentsJson.cipherraise;
export const VERIFIED_E2E_RUN1 = EVIDENCE_DEPLOYMENT.livePhase3E2E.run1;
export const ZERO_HANDLE = "0x0000000000000000000000000000000000000000000000000000000000000000" as Hex;
