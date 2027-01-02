// A recorded run on BSC Testnet (chain 97) with N funded wallets, for the evidence folder.
//
//   PRIVATE_KEY=0x... tsx scripts/evidence-run.ts <launch|refund|abort|crowd|crowd-miss|large-crowd|oversubscribed|dividends|whitelist|price|price-miss> <run-dir> [wallets=3] [saleSeconds=300]
//
//   launch : N wallets contribute different amounts (total between the minimum and the hard cap), then close, finalize,
//            finalizeUnwrap, launch, and each wallet claims its share to its own address.
//   refund : N wallets contribute a total under the minimum, then close, finalize (the raise moves to Refunding) and each
//            wallet takes its refund. The script checks that the total was never opened (total-sealed.txt).
//   abort  : target a below-floor launch, confirm a revert by simulation, then rerun after the 24 h delay for refunds.
//            This creates a NEW raise. Set BSC_TESTNET_RPC_URL to an archive node for resume and the leak scan.
//            For the existing timed raises use live-path-checks.ts instead.
//   crowd  : like launch, with a minimum crowd of 3. The contract checks the crowd under encryption and the wallet count
//            stays sealed (count-sealed.txt).
//   crowd-miss : 3 or 4 wallets against a minimum crowd of 5. Enough money, too few wallets: the raise refunds, and the
//            script checks that neither the total nor the reason was opened and that Zama refuses to decrypt it.
//   oversubscribed : a total above the hard cap. The pool takes the cap and each wallet gets its part of the rest back
//            with its shares (excess-returned.txt).
//   dividends : like crowd, with 5 wallets. Then wallet 4 buys and sells the token, the vault takes in the trading tax, and
//            all five wallets claim a dividend. Wallet 2 signs and wallet 1 pays its gas. Each wallet checks that its cUSD
//            went up by exactly its part (dividends-checked.txt), and that it holds its part of the token (shares-checked.txt).
//   whitelist : like dividends, with a private list of eight members. Five of them prove in zero knowledge that they are on
//            it and join with one wallet each. The script checks by simulation that a wallet that has not joined, a member's
//            second wallet, a copied proof and somebody from another list are refused, and that no member code is on chain
//            (list-checked.txt). The hosted keeper sends close, finalize, finalizeUnwrap and launch.
//   large-crowd : like crowd, with 30 or more wallets against a minimum crowd of 30, a few at a time. The raise is named
//            "CipherRaise N test wallets", so nobody takes the wallets for N people. Allow 900 seconds for 50 wallets.
//   price  : a raise with hidden price limits, with exactly 5 wallets. Each stores an encrypted highest price, then contributes.
//            One of the five set its price too low and gets all of its money back with the same claim as the four buyers.
//            Then the trades and dividends of the dividends mode. The record never says which wallet lost
//            (prices-sealed.txt, claims-checked.txt, dividends-checked.txt).
//   price-miss : 3 wallets with hidden limits whose money fills no price. The raise opens two zeros and refunds
//            (prices-sealed.txt, balances-restored.txt).
//            In both, the hosted keeper sends close, finalize, finalizeUnwrap and launch. Allow 600 seconds for the sale. At 0.2
//            gwei the creator needs about 0.02 tBNB for price and 0.012 for price-miss.
//
// Every transaction hash is written to <run-dir>/transactions.json the moment it is sent, and the run resumes where it
// stopped when started again with the same <run-dir>: a step already recorded as done is skipped, one recorded as sent
// is looked up on chain. Files in <run-dir>:
//   addresses.json         launcher, share token, vault, token, and the test wallets' addresses. Safe to commit.
//   transactions.json      step, wallet label, hash, status. Safe to commit.
//   transactions.md        the same as a table with explorer links.
//   accounts.private.json  run salt and addresses. Resume with the same deployer. Never commit.
//   members.private.json   in whitelist mode, the members' secrets and codes. Never commit.
//   amounts.private.json   the plain contribution, wrap and (after the claims) share amounts of each wallet. git-ignored: read by check-no-amount-leak.ts
// Amounts are never printed or written to a committed file (the wraps are public on chain but are kept out too). Every wallet wraps the same amount, the wallet limit, so a public wrap says nothing about
// the contribution. Outside the whitelist and the two price modes, do not run a keeper on the factory during a recorded run: two senders
// for one step make one of them revert.
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  getContractAddress,
  http,
  keccak256,
  parseAbi,
  parseAbiItem,
  parseEther,
  zeroHash,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { evidenceWallets } from "./evidence-wallets.ts";
import { gasPriceWithFloor, LAUNCH_GAS_LIMIT, RaiseState as State } from "../supabase/functions/_shared/keeper-decision.ts";
import { claimTypedData } from "../apps/web/src/lib/claim-typed-data.ts";
import { payoutMatches } from "../apps/web/src/lib/payout-check.ts";
import { classifyDecrypt } from "./amount-leak.ts";
import { evidenceMembers, listSpots } from "./evidence-list.ts";
import { abortBudget, prepareAbort } from "./evidence-abort.ts";
import { clearingOf, drawPriceRun, forEachLimit, isPriceMode, raiseTerms, type Mode } from "./evidence-terms.ts";
import { PRICE_FACTORY_ADDRESS, PRICE_LEVEL_LIST, priceOutcome } from "../apps/web/src/lib/price-limit.ts";
import { FLAP_RAISE_CONFIG, LISTED_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { PRIVATE_WHITELIST_ABI } from "../apps/web/src/lib/contracts.ts";
import { LIST_FACTORY_ADDRESS, WHITELIST_ADDRESS, type Member } from "../apps/web/src/lib/member-list.ts";
import { listRoot, newMember, proveMembership } from "../apps/web/src/lib/private-whitelist.ts";
import { MAX_SALE_SECONDS, MIN_SALE_SECONDS } from "../apps/web/src/lib/raise-form-validation.ts";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const portal = deployments.flap.portal as Address;
const tokenImpl = deployments.flap.tokenImpl as Address;
const quoteUsd = deployments.flap.quoteUsd as Address;
const cUsd = deployments.cipherraise.confidentialQuoteToken as Address;
const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter as Address;
const vaultFactory = deployments.cipherraise.crowdTaxVaultFactory as Address;
const acl = deployments.zama.acl as Address;
const v2Router = deployments.flap.v2Router as Address;

const PORTAL_ABI = parseAbi([
  "function launcherFactoryMultiplier(address factory) view returns (bool enabled, uint16 multiplierBps)",
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
]);
const FACTORY_ABI = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);
const LAUNCHER_ABI = parseAbi([
  "function finalizedAt() view returns (uint64)",
  "function ABORT_LAUNCH_DELAY() view returns (uint64)",
  "function abortLaunch()",
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function totalRaised() view returns (bytes32)",
  "function unwrapRequestId() view returns (bytes32)",
  "function shareToken() view returns (address)",
  "function taxVault() view returns (address)",
  "function launchedToken() view returns (address)",
  "function revealedTotal() view returns (uint64)",
  "function claimed(address) view returns (bool)",
  "function refunded(address) view returns (bool)",
  "function close()",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function launch()",
  "function claimTo(address recipient)",
  "function refund()",
  "function nonzeroCount() view returns (bytes32)",
  "function hardCap() view returns (uint64)",
  "function excessUnits() view returns (uint64)",
  "function reservedUnits() view returns (uint64)",
]);
/** What a raise with hidden limits has in place of the one total. */
const PRICE_ABI = parseAbi([
  "function setMaxPrice(bytes32 level, bytes inputProof)",
  "function openedLevel() view returns (bytes32)",
  "function openedDemand() view returns (bytes32)",
  "function clearingLevel() view returns (uint8)",
  "function maxLevel(address) view returns (bytes32)",
  "function levelHandles(uint8 k) view returns (bytes32 demand, bytes32 crowd)",
]);
const SETTLE_EVENTS = parseAbi([
  "event RaiseClosed(bytes32 indexed totalHandle)",
  "event RaiseFinalized(uint64 plainTotal, uint8 indexed nextState)",
  "event RaiseClosed(bytes32 indexed levelHandle, bytes32 indexed demandHandle)",
  "event RaiseFinalized(uint8 level, uint64 demandUnits, uint8 indexed nextState)",
  "event TokenLaunched(address indexed token, address indexed pool, address indexed shareToken, address taxVault, uint256 poolQuoteWei)",
]);
const UNWRAP_EVENT = parseAbiItem(
  "event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)",
);
const VAULT_ABI = parseAbi([
  "function syncRevenue() returns (uint64)",
  "function totalRevenueSynced() view returns (uint256)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function claimedTax(address) view returns (bytes32)",
  "function claimNonces(address) view returns (uint256)",
  "function claim()",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
]);
const ROUTER_ABI = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);
const ACL_ABI = parseAbi([
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
]);
const ERC20_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);
const WRAPPER_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
]);
const RATE = 1_000_000_000_000n; // the quote token has 18 decimals, the confidential one 6

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const chain = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
} as const;
const publicClient = createPublicClient({ chain, transport: http(rpc), pollingInterval: 1000 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Wallet = ReturnType<typeof createWalletClient>;
const walletFor = (pk: Hex) => createWalletClient({ account: privateKeyToAccount(pk), chain, transport: http(rpc) });
const sdkFor = (walletClient: Wallet) =>
  new ZamaSDK(createConfig({ chains: [bscTestnet], publicClient, walletClient, relayers: { [bscTestnet.id]: node() } }));

// ---- the record --------------------------------------------------------------------------------------------------

interface Step {
  step: string;
  wallet: string;
  hash: Hex;
  status: "sent" | "ok" | "failed";
  attempts?: number;
  /** Hashes of earlier attempts, kept so the leak check still scans a reverted or dropped transaction. */
  previous?: Hex[];
  at: string;
}

class Run {
  steps: Step[] = [];
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    if (existsSync(this.file("transactions.json"))) this.steps = JSON.parse(readFileSync(this.file("transactions.json"), "utf8"));
  }
  file(name: string) {
    return resolve(this.dir, name);
  }
  save() {
    writeFileSync(this.file("transactions.json"), `${JSON.stringify(this.steps, null, 2)}\n`);
  }
  readJson<T>(name: string, fallback: T): T {
    return existsSync(this.file(name)) ? (JSON.parse(readFileSync(this.file(name), "utf8")) as T) : fallback;
  }
  writeJson(name: string, value: unknown) {
    writeFileSync(this.file(name), `${JSON.stringify(value, null, 2)}\n`, { mode: name.endsWith(".private.json") ? 0o600 : 0o644 });
  }

  /**
   * Sends one transaction as step `step`, once. The hash is on disk before the receipt is awaited.
   * A step recorded as "ok" is skipped. One recorded as "sent" is looked up by hash, not sent again. One recorded as
   * "failed" (it reverted) is sent again and its attempt count goes up.
   */
  async tx(step: string, label: string, send: (gasPrice: bigint) => Promise<Hex>) {
    let known = this.steps.find((s) => s.step === step);
    if (known?.status === "ok") {
      console.log(`[skip] ${step} already done (${known.hash})`);
      return publicClient.getTransactionReceipt({ hash: known.hash });
    }
    if (known?.status === "sent") {
      console.log(`[resume] ${step} was sent as ${known.hash}`);
      return this.settle(known, await publicClient.waitForTransactionReceipt({ hash: known.hash }));
    }
    const gasPrice = gasPriceWithFloor(await publicClient.getGasPrice());
    if (gasPrice > 200_000_000n) throw new Error("Gas exceeds the testnet evidence budget");
    const hash = await send(gasPrice);
    if (known) {
      known.previous = [...(known.previous ?? []), known.hash];
      known.hash = hash;
      known.status = "sent";
      known.attempts = (known.attempts ?? 1) + 1;
      known.at = new Date().toISOString();
    } else {
      known = { step, wallet: label, hash, status: "sent", at: new Date().toISOString() };
      this.steps.push(known);
    }
    this.save();
    return this.settle(known, await publicClient.waitForTransactionReceipt({ hash }));
  }

  private settle(step: Step, receipt: Awaited<ReturnType<typeof publicClient.getTransactionReceipt>>) {
    if (receipt.status !== "success") {
      step.status = "failed"; // the next run sends it again
      this.save();
      throw new Error(`${step.step} reverted (tx=${step.hash}); start the run again to retry it`);
    }
    step.status = "ok";
    this.save();
    console.log(`[tx OK] ${step.step}: ${step.hash}`);
    return receipt;
  }

  markdown() {
    const rows = this.steps.map((s) => `| ${s.step} | ${s.wallet} | [${s.hash.slice(0, 10)}…](https://testnet.bscscan.com/tx/${s.hash}) | ${s.status} |`);
    writeFileSync(this.file("transactions.md"), ["| Step | Wallet | Transaction | Status |", "|---|---|---|---|", ...rows, ""].join("\n"));
  }
}

// ---- chain helpers -----------------------------------------------------------------------------------------------

async function waitUntil(ts: bigint, label: string) {
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= ts) return;
    console.log(`[wait] ${label}: ${ts - now}s left`);
    await sleep(Math.min(Number(ts - now) * 1000, 5000));
  }
}

async function decryptPublic(sdk: ZamaSDK, handles: Hex[], label: string) {
  for (let attempt = 1; attempt <= 16; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues(handles);
    } catch (err) {
      console.log(`[relayer] ${label} attempt ${attempt}/16 failed; retrying in 5s`);
      if (attempt === 16) throw err;
      await sleep(5000);
    }
  }
  throw new Error("unreachable");
}

function clearOf(dec: { clearValues: Record<Hex, unknown> }, handle: Hex, label: string): bigint {
  const v = dec.clearValues[handle];
  if (v === undefined || v === null) throw new Error(`relayer returned no clear value for ${label}`);
  return BigInt(v as string | number | bigint | boolean);
}

function mineTaxTokenSalt(): Hex {
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = BigInt(Date.now()) * 1_000_000n;
  for (let i = 0n; ; i++) {
    const salt = keccak256(toHex(seedBase + i));
    if (getContractAddress({ opcode: "CREATE2", from: portal, salt, bytecodeHash }).toLowerCase().endsWith("7777")) return salt;
  }
}

/** N different random amounts that add up to somewhere in [low, high] (whole tokens, with a random fraction). */
function randomAmounts(n: number, lowTotal: number, highTotal: number): bigint[] {
  const out = new Set<bigint>();
  while (out.size < n) {
    const whole = randomInt(Math.ceil(lowTotal / n) + 1, Math.floor(highTotal / n));
    out.add(BigInt(whole) * 1_000_000n + BigInt(randomInt(0, 1_000_000)));
  }
  return [...out];
}

/** Whether anyone may ask Zama to open `handle`. Nothing can close it again once it is open. */
const isPublic = (handle: Hex) =>
  publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "isAllowedForDecryption", args: [handle] });

/** Asks Zama's service itself to open a value. Only its refusal is good news here. */
const tryToOpen = async (sdk: ZamaSDK, handle: Hex) =>
  classifyDecrypt(await sdk.decryption.decryptPublicValues([handle])
    .then(() => ({ ok: true as const }), (error) => ({ ok: false as const, error })));

/**
 * After a failed raise: the only value it opened is a zero. Neither the chain nor Zama gives out the real total, how
 * many wallets counted, or which minimum was missed.
 */
async function checkTotalSealed(run: Run, launcher: Address, sdk: ZamaSDK, sealedTotal: Hex) {
  const read = { address: launcher, abi: LAUNCHER_ABI } as const;
  const [revealed, count] = await Promise.all([
    publicClient.readContract({ ...read, functionName: "revealedTotal" }),
    publicClient.readContract({ ...read, functionName: "nonzeroCount" }),
  ]);
  const [totalOpen, countOpen] = await Promise.all([isPublic(sealedTotal), isPublic(count)]);
  const [total, wallets] = [await tryToOpen(sdk, sealedTotal), await tryToOpen(sdk, count)];
  const lines = [
    `the value the contract opened is zero: ${revealed === 0n ? "yes" : "NO"}`,
    `Zama's access list keeps the real total closed to the public: ${totalOpen ? "NO" : "yes"}`,
    `public decryption of the real total: ${total}`,
    `Zama's access list keeps the number of counted wallets closed: ${countOpen ? "NO" : "yes"}`,
    `public decryption of the number of counted wallets: ${wallets}`,
  ];
  writeFileSync(run.file("total-sealed.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  if (revealed !== 0n || totalOpen || countOpen || total !== "refused" || wallets !== "refused") process.exitCode = 1;
}

/**
 * Waits for the hosted keeper to take a raise from its deadline to launch or refunds, and records the
 * transactions it sent. Anyone may send them, so a raise the keeper misses can also be settled on its page.
 */
async function settledByKeeper(run: Run, launcher: Address, createdAt: bigint) {
  const state = () => publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "state" });
  const giveUp = Date.now() + 15 * 60_000;
  for (let now = await state(), last = -1; now !== State.Launched && now !== State.Refunding; now = await state()) {
    if (now !== last) console.log(`[keeper] the raise is ${Object.entries(State).find(([, value]) => value === now)?.[0]}`);
    last = now;
    if (Date.now() > giveUp) throw new Error("the keeper has not settled the raise in 15 minutes: settle it on its page, then run this again");
    await sleep(3000);
  }
  if (run.steps.some((s) => s.step === "finalize")) return;
  const toBlock = await publicClient.getBlockNumber();
  const id = await publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
  const [settled, unwrapped] = await Promise.all([
    publicClient.getLogs({ address: launcher, events: SETTLE_EVENTS, fromBlock: createdAt, toBlock }),
    id === zeroHash ? [] : publicClient.getLogs({ address: cUsd, event: UNWRAP_EVENT, args: { unwrapRequestId: id }, fromBlock: createdAt, toBlock }),
  ]);
  const step = { RaiseClosed: "close", RaiseFinalized: "finalize", UnwrapFinalized: "finalizeUnwrap", TokenLaunched: "launch" } as const;
  for (const log of [...settled, ...unwrapped].sort((a, b) => Number(a.blockNumber - b.blockNumber))) {
    const { timestamp } = await publicClient.getBlock({ blockNumber: log.blockNumber });
    run.steps.push({ step: step[log.eventName], wallet: "keeper", hash: log.transactionHash, status: "ok", at: new Date(Number(timestamp) * 1000).toISOString() });
    console.log(`[keeper] ${step[log.eventName]}: ${log.transactionHash}`);
  }
  run.save();
}

/** After a raise with hidden limits: what it opened, and that Zama keeps every level and every wallet's highest price closed. */
async function checkPricesSealed(run: Run, launcher: Address, wallets: Address[], sdk: ZamaSDK, failed: boolean) {
  const read = { address: launcher, abi: PRICE_ABI } as const;
  const [level, demand] = await Promise.all((["openedLevel", "openedDemand"] as const).map((functionName) => publicClient.readContract({ ...read, functionName })));
  const opened = (await decryptPublic(sdk, [level, demand], "opened values")).clearValues;
  const books = await Promise.all(PRICE_LEVEL_LIST.map((k) => publicClient.readContract({ ...read, functionName: "levelHandles", args: [k] })));
  const limits = await Promise.all(wallets.map((wallet) => publicClient.readContract({ ...read, functionName: "maxLevel", args: [wallet] })));
  const levelOpen = (await Promise.all(books.flat().map(isPublic))).includes(true);
  const limitOpen = (await Promise.all(limits.map(isPublic))).includes(true);
  const readers = await Promise.all(limits.map((handle) => Promise.all(wallets.map((wallet) =>
    publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "persistAllowed", args: [handle, wallet] })))));
  const ownOnly = readers.every((row, i) => row.every((yes, j) => yes === (i === j)));
  const [lowest, crowd, limit] = [await tryToOpen(sdk, books[0][0]), await tryToOpen(sdk, books[0][1]), await tryToOpen(sdk, limits[0])];
  const zeros = BigInt(opened[level] as bigint) === 0n && BigInt(opened[demand] as bigint) === 0n;
  const lines = [
    ...(failed ? [`the two values the contract opened are zeros: ${zeros ? "yes" : "NO"}`] : []),
    `Zama's access list keeps the demand and the number of wallets closed at all eight levels: ${levelOpen ? "NO" : "yes"}`,
    `public decryption of the demand at the lowest level, which is the total of all wallets: ${lowest}`,
    `public decryption of the number of counted wallets there: ${crowd}`,
    `Zama's access list keeps every wallet's highest price closed to the public: ${limitOpen ? "NO" : "yes"}`,
    `each highest price can be read by its own wallet and none of the others: ${ownOnly ? "yes" : "NO"}`,
    `public decryption of a wallet's highest price: ${limit}`,
  ];
  writeFileSync(run.file("prices-sealed.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  if ((failed && !zeros) || levelOpen || limitOpen || !ownOnly || [lowest, crowd, limit].some((outcome) => outcome !== "refused")) {
    throw new Error("a price check failed; see prices-sealed.txt");
  }
}

const SEMAPHORE = resolve(here, "../apps/web/public/semaphore/semaphore-16");

/** The `join` call for one member and one wallet, with a real proof made on this machine from the files the site serves. */
async function joinCall(raise: Address, codes: string[], secret: string, wallet: Address) {
  const proof = await proveMembership({
    secret, codes, wallet, chainId: 97, whitelist: WHITELIST_ADDRESS, raise, artifacts: { wasm: `${SEMAPHORE}.wasm`, zkey: `${SEMAPHORE}.zkey` },
  });
  return {
    address: WHITELIST_ADDRESS, abi: PRIVATE_WHITELIST_ABI, functionName: "join", gas: 500_000n,
    args: [raise, wallet, BigInt(proof.nullifier), proof.points.map(BigInt) as unknown as readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint]],
  } as const;
}

/** The name of the error a call ends with, or "accepted". Nothing is sent. */
const refusal = (request: Record<string, unknown>) => publicClient.simulateContract(request as never).then(() => "accepted", (error) => {
  const reverted = error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!reverted) throw error;
  return (reverted as ContractFunctionRevertedError).data?.errorName ?? "another error";
});

/** Where the run's transactions and their logs hold a member's code. */
async function codesOnChain(run: Run, codes: string[]) {
  const blobs: { where: string; hex: string }[] = [];
  for (const { step, hash } of run.steps) {
    const [tx, receipt] = await Promise.all([publicClient.getTransaction({ hash }), publicClient.getTransactionReceipt({ hash })]);
    blobs.push({ where: `${step} input`, hex: tx.input }, ...receipt.logs.map((log, i) => ({ where: `${step} log ${i}`, hex: [...log.topics, log.data].join("") })));
  }
  return listSpots(blobs, codes);
}

/** After the five joined: who is still refused, and that the chain saw no member's code. Only yes or no is written. */
async function checkList(run: Run, raise: Address, members: Member[], wallets: Address[], outsider: Address, earlyRefusal: string) {
  const codes = members.map((m) => m.code);
  const list = { address: WHITELIST_ADDRESS, abi: PRIVATE_WHITELIST_ABI } as const;
  const [root, ...joined] = await Promise.all([
    publicClient.readContract({ ...list, functionName: "rootOf", args: [raise] }),
    ...wallets.map((wallet) => publicClient.readContract({ ...list, functionName: "isAdmitted", args: [raise, wallet] })),
  ]);
  const from = (request: Awaited<ReturnType<typeof joinCall>>) => refusal({ ...request, account: outsider });
  const second = await from(await joinCall(raise, codes, members[0].secret, outsider));
  // A proof of a member who has not joined, made for one wallet and sent for another.
  const unused = await joinCall(raise, codes, members[wallets.length].secret, wallets[0]);
  const copied = await from({ ...unused, args: [raise, outsider, unused.args[2], unused.args[3]] });
  const stranger = newMember();
  const other = await from(await joinCall(raise, [stranger.code, newMember().code], stranger.secret, outsider));

  const spots = await codesOnChain(run, codes);
  const yes = (ok: boolean) => (ok ? "yes" : "NO");
  const lines = [
    `the raise holds the fingerprint of the list of ${codes.length}: ${yes(String(root) === listRoot(codes))}`,
    `all ${wallets.length} wallets joined with a zero-knowledge proof: ${yes(!joined.includes(false))}`,
    `before joining, a wallet's contribution is refused (NotOnWhitelist): ${yes(earlyRefusal === "NotOnWhitelist")}`,
    `a member who joined cannot bring a second wallet (MemberAlreadyJoined): ${yes(second === "MemberAlreadyJoined")}`,
    `a proof made for one wallet does not admit another (InvalidProof): ${yes(copied === "InvalidProof")}`,
    `a proof from another list does not admit anybody (InvalidProof): ${yes(other === "InvalidProof")}`,
    `no member's code is in the ${run.steps.length} transactions or their logs up to the last contribution: ${yes(spots.length === 0)}`,
    "The refusals were simulated against the live contracts, so they left no transaction.",
  ];
  writeFileSync(run.file("list-checked.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  if (lines.some((line) => line.endsWith("NO"))) throw new Error("a list check failed; see list-checked.txt");
}

/** A contract write, as the function `Run.tx` calls with the gas price it chose. */
const call = (wallet: Wallet, params: Record<string, unknown>) => (gasPrice: bigint) =>
  wallet.writeContract({ ...params, gasPrice } as never);

/**
 * Wallet 4 trades on the token's own pool, anyone moves the trading tax into the vault, and every wallet claims its part.
 * Each wallet then opens its own cUSD balance from the block before its claim and from the claim's block. The increase must be
 * exactly what the vault's public index says for the money that bought tokens. `bought` leaves out a wallet whose highest
 * price was too low: its claim looks the same and pays an encrypted zero. Only yes or no is printed.
 */
async function payDividends(
  run: Run, wallets: Wallet[], names: string[], token: Address, vault: Address,
  bought: Record<string, string>, dividends: Record<string, string>, save: () => void,
  withSdk: <T>(i: number, use: (sdk: ZamaSDK) => Promise<T>) => Promise<T>,
) {
  const address = (i: number) => wallets[i].account!.address;
  const trader = wallets[3];
  const spend = parseEther("2500");
  const swap = (path: Address[], amount: () => Promise<bigint>, gas: bigint) => async (gasPrice: bigint) => call(trader, {
    address: v2Router, abi: ROUTER_ABI, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [await amount(), 0n, path, address(3), BigInt(Math.floor(Date.now() / 1000) + 1200)], gas,
  })(gasPrice);
  const held = () => publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [address(3)] });
  await run.tx("swap.mint", names[3], call(trader, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [address(3), spend], gas: 200_000n }));
  await run.tx("swap.approve", names[3], call(trader, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [v2Router, spend], gas: 100_000n }));
  await run.tx("swap.buy", names[3], swap([quoteUsd, token], async () => spend, 2_000_000n));
  await run.tx("swap.approveToken", names[3], async (gasPrice) =>
    call(trader, { address: token, abi: ERC20_ABI, functionName: "approve", args: [v2Router, await held()], gas: 100_000n })(gasPrice));
  await run.tx("swap.sell", names[3], swap([token, quoteUsd], async () => (await held()) * 8n / 10n, 3_000_000n));
  await run.tx("vault.syncRevenue", names[0], call(wallets[0], { address: vault, abi: VAULT_ABI, functionName: "syncRevenue", gas: 3_000_000n }));
  if (await publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "totalRevenueSynced" }) === 0n) {
    throw new Error("the vault took in no trading tax");
  }

  const lines: string[] = [];
  for (let i = 0; i < wallets.length; i++) {
    const relayed = i === 1;
    const receipt = await run.tx(`${names[i]}.dividend`, names[i], async (gasPrice) => {
      if (!relayed) return call(wallets[i], { address: vault, abi: VAULT_ABI, functionName: "claim", gas: 3_000_000n })(gasPrice);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const nonce = await publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "claimNonces", args: [address(i)] });
      const signature = await wallets[i].signTypedData({
        account: wallets[i].account!,
        ...claimTypedData({
          kind: "vault", chainId: 97, verifyingContract: vault, contributor: address(i), recipient: address(i),
          relayer: address(0), nonce, deadline,
        }),
      } as never);
      return call(wallets[0], {
        address: vault, abi: VAULT_ABI, functionName: "claimToWithSig",
        args: [address(i), address(i), address(0), deadline, signature], gas: 3_000_000n,
      })(gasPrice);
    });
    if (!dividends[names[i]]) {
      const balance = (blockNumber: bigint) =>
        publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [address(i)], blockNumber });
      const paid = (blockNumber: bigint) =>
        publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "claimedTax", args: [address(i)], blockNumber });
      const at = receipt.blockNumber;
      const [before, after, paidBefore, paidAfter, accumulator] = await Promise.all([
        balance(at - 1n), balance(at), paid(at - 1n), paid(at),
        publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "accRevenuePerUnit", blockNumber: at }),
      ]);
      if (paidBefore !== zeroHash) throw new Error(`${names[i]} had already claimed a dividend`);
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([
        { encryptedValue: before, contractAddress: cUsd }, { encryptedValue: after, contractAddress: cUsd },
        { encryptedValue: paidAfter, contractAddress: vault },
      ]));
      const [start, end, entitled] = [before, after, paidAfter].map((handle) => BigInt(clear[handle] as bigint));
      const right = bought[names[i]]
        ? payoutMatches(BigInt(bought[names[i]]), start, end, { kind: "dividend", accumulator, paidBefore: 0n, paidAfter: entitled })
        : end === start && entitled === 0n;
      if (!right) throw new Error(`${names[i]}: the dividend is not the expected part`);
      // The leak check looks for amounts, and a zero is not one.
      if (end > start) dividends[names[i]] = (end - start).toString();
      save();
    }
    lines.push(`${names[i]} (${relayed ? "relayed by wallet1" : "direct"}): its cUSD went up by exactly ${Object.keys(bought).length === names.length ? "its dividend" : "the dividend it is owed"}: yes`);
  }

  // Who may open each wallet's dividend record: its owner, none of the other four, and not the public.
  const blockNumber = await publicClient.getBlockNumber();
  for (let i = 0; i < wallets.length; i++) {
    const handle = await publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "claimedTax", args: [address(i)], blockNumber });
    const allowed = await Promise.all(wallets.map((_, j) =>
      publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "persistAllowed", args: [handle, address(j)], blockNumber })));
    if (allowed.some((yes, j) => yes !== (i === j)) || await isPublic(handle)) throw new Error(`${names[i]}: someone else may open its dividend`);
  }
  lines.push(`block ${blockNumber}: only its owner, among the five wallets and the public, may open each dividend record: yes`);
  writeFileSync(run.file("dividends-checked.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
}

// ---- the run -----------------------------------------------------------------------------------------------------

async function main(mode: Mode, dir: string, n: number, saleSeconds: number, pk: Hex) {
  if (!Number.isSafeInteger(n) || n < 2) throw new Error("use at least 2 wallets");
  if (!Number.isSafeInteger(saleSeconds) || saleSeconds < MIN_SALE_SECONDS || saleSeconds > MAX_SALE_SECONDS) {
    throw new Error(`sale length must be ${MIN_SALE_SECONDS} to ${MAX_SALE_SECONDS} whole seconds`);
  }
  if (mode === "abort" && !process.env.BSC_TESTNET_RPC_URL) {
    throw new Error("set BSC_TESTNET_RPC_URL to a testnet archive RPC: resume and the leak scan need over 24 hours of history");
  }
  if (await publicClient.getChainId() !== chain.id) throw new Error("expected BSC testnet (97)");
  const run = new Run(resolve(dir));
  const creator = walletFor(pk);
  const creatorAddr = creator.account!.address;

  // A folder belongs to one mode, wallet count and sale length. Starting it again with other settings is refused.
  const meta = { mode, wallets: n, saleSeconds };
  const savedMeta = run.readJson<typeof meta | undefined>("run.json", undefined);
  if (savedMeta && JSON.stringify(savedMeta) !== JSON.stringify(meta)) {
    throw new Error(`${dir} was started as ${JSON.stringify(savedMeta)}, not ${JSON.stringify(meta)}; use a new folder`);
  }
  run.writeJson("run.json", meta);

  const priced = isPriceMode(mode);
  const listed = mode === "whitelist";
  const byKeeper = priced || listed;
  const factory = (priced ? PRICE_FACTORY_ADDRESS : listed ? LIST_FACTORY_ADDRESS : deployments.cipherraise.launcherFactory) as Address;
  const fails = mode === "refund" || mode === "crowd-miss" || mode === "price-miss";
  const { hardCap, walletCap, minContributors, ...drawn } = raiseTerms(mode, n);
  let { minRaise, low, high } = drawn;
  if (mode === "abort") {
    const saved = run.readJson<{ factory: Address; enabled: boolean; multiplierBps: number } | undefined>("floor.json", undefined);
    if (saved && saved.factory !== factory) throw new Error("factory changed since setup; check the original deployment");
    const [enabled, multiplierBps] = saved
      ? [saved.enabled, saved.multiplierBps] as const
      : await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "launcherFactoryMultiplier", args: [factory] });
    ({ low, high } = abortBudget(enabled, multiplierBps, n));
    minRaise = BigInt(low) * 1_000_000n;
    if (!saved) run.writeJson("floor.json", { factory, enabled, multiplierBps });
  }

  // Wallets and amounts are made once and kept, so a resumed run uses the same ones.
  const wallets = evidenceWallets(run.dir, pk, mode === "abort" ? n + 1 : n, run.steps.length > 0).map(walletFor);
  const caller = mode === "abort" ? wallets.pop() : undefined;
  // Every wallet has its own nonce, so a large crowd can act a few wallets at a time. The small runs keep one at a time.
  const atOnce = mode === "large-crowd" ? 5 : 1;
  const gasMoney = parseEther(mode === "large-crowd" ? "0.0012" : priced ? "0.0025" : listed ? "0.003" : "0.006");
  const names = wallets.map((_, i) => `wallet${i + 1}`);

  // Three more members than wallets, so the list stays longer than the crowd that joined.
  const members = listed ? evidenceMembers(run.dir, n + 3, run.steps.length > 0) : [];
  const codes = members.map((m) => m.code);

  type Amounts = { contributions: Record<string, string>; wraps: Record<string, string>; shares?: Record<string, string>; dividends?: Record<string, string>; totals?: Record<string, string>; levels?: Record<string, number> };
  let amounts = run.readJson<Amounts>("amounts.private.json", { contributions: {}, wraps: {} });
  if (Object.keys(amounts.contributions).length !== n) {
    if (run.steps.length) throw new Error("cannot replace amounts after starting a run");
    const drawn = priced ? drawPriceRun(mode as "price" | "price-miss", n, (max) => randomInt(max)) : undefined;
    const picks = drawn?.map((w) => w.amount) ?? randomAmounts(n, low, high);
    amounts = { contributions: {}, wraps: {}, ...(drawn && { levels: Object.fromEntries(drawn.map((w, i) => [names[i], w.level])) }) };
    names.forEach((name, i) => {
      amounts.contributions[name] = picks[i].toString();
      // Every wallet wraps the same amount, the wallet limit. A wrap is public, so a wrap tied to the contribution would
      // narrow it down. The limit is above every contribution, so a wrap never equals one.
      amounts.wraps[name] = walletCap.toString();
    });
    // A failed raise, or one with hidden limits, keeps the total sealed, so the leak check looks for the total too.
    if (fails || priced) amounts.totals = { raise: picks.reduce((sum, v) => sum + v, 0n).toString() };
    run.writeJson("amounts.private.json", amounts);
  }

  // 1. Create the raise.
  let addrs = run.readJson<Record<string, unknown>>("addresses.json", {});
  let launcher = addrs.launcher as Address | undefined;
  if (!launcher) {
    const saltLockFee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
    if (saltLockFee > parseEther("0.005")) throw new Error("Salt fee exceeds the testnet evidence budget");
    const terms = {
      name: mode === "large-crowd" ? `CipherRaise ${n} test wallets` : { dividends: "CipherRaise Dividends", whitelist: "CipherRaise Private List", price: "CipherRaise Hidden Limits", "price-miss": "CipherRaise Limits Miss" }[mode as string] ?? `CipherRaise ${mode}`,
      symbol: { launch: "EVLCH", refund: "EVRFD", abort: "EVABT", crowd: "EVCRD", "crowd-miss": "EVMIS", "large-crowd": "EVBIG", oversubscribed: "EVOVR", dividends: "CRDIV", whitelist: "CRLIST", price: "CRHID", "price-miss": "CRHMS" }[mode],
      meta: "ipfs://cipherraise-evidence-run",
      salt: mineTaxTokenSalt(),
      minRaise,
      hardCap,
      walletCap,
      saleDuration: saleSeconds,
      quoteAdapter,
      vaultFactory,
      auditor: zeroAddress,
      creatorBps: 0,
      vestingDuration: 0,
      minContributors,
    };
    const cfg = listed ? encodeAbiParameters(LISTED_RAISE_CONFIG, [{ ...terms, whitelistRoot: BigInt(listRoot(codes)) }])
      : encodeAbiParameters(FLAP_RAISE_CONFIG, [terms]);
    const created = await run.tx("create", "creator", call(creator, {
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [factory, cfg],
      value: saltLockFee,
      gas: listed ? 1_900_000n : 1_800_000n,
    }));
    for (const log of created.logs) {
      if (log.address.toLowerCase() !== factory.toLowerCase()) continue;
      try {
        const d = decodeEventLog({ abi: FACTORY_ABI, data: log.data, topics: log.topics });
        if (d.eventName === "ConfidentialLauncherCreated") launcher = d.args.launcher;
      } catch {
        /* another event */
      }
    }
    if (!launcher) throw new Error("ConfidentialLauncherCreated event not found");
    addrs = { factory, launcher, wallets: wallets.map((w) => w.account!.address), abortCaller: caller?.account!.address };
    run.writeJson("addresses.json", addrs);
  }

  const L = launcher as Address;
  // One SDK at a time per wallet being worked on: fifty open at once would hold fifty sets of keys and workers.
  const withSdk = async <T>(i: number, use: (sdk: ZamaSDK) => Promise<T>) => {
    const sdk = sdkFor(wallets[i]);
    try {
      return await use(sdk);
    } finally {
      sdk.terminate();
    }
  };
  const creatorSdk = sdkFor(creator);

  const deadline = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "saleDeadline" });
  const pastDeadline = async () => (await publicClient.getBlock({ blockTag: "latest" })).timestamp >= deadline;

  // 2. Each wallet: gas, mint, approve, wrap, contribute.
  const fundGas = (i: number) => run.tx(`${names[i]}.fundGas`, "creator", (gasPrice) =>
    creator.sendTransaction({ to: wallets[i].account!.address, value: gasMoney, gasPrice } as never));
  // The creator pays from one nonce, so with several wallets at once all the gas money goes out first.
  if (atOnce > 1) for (let i = 0; i < n; i++) await fundGas(i);
  await forEachLimit(n, atOnce, async (i) => {
    const w = wallets[i];
    const name = names[i];
    const addr = w.account!.address;
    const wrapAmount = BigInt(amounts.wraps[name]);
    if (atOnce === 1) await fundGas(i);
    await run.tx(`${name}.mint`, name, call(w, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [addr, wrapAmount * RATE], gas: 200_000n }));
    await run.tx(`${name}.approve`, name, call(w, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [cUsd, wrapAmount * RATE], gas: 100_000n }));
    await run.tx(`${name}.wrap`, name, call(w, { address: cUsd, abi: WRAPPER_ABI, functionName: "wrap", args: [addr, wrapAmount * RATE], gas: 1_500_000n }));
    // A contribution after the deadline reverts with SaleClosed, and so would every restart. Stop with a clear message.
    // The encryption happens inside the send function, so a resumed run that already sent this step does not redo it.
    if (priced) await run.tx(`${name}.setMaxPrice`, name, async (gasPrice) => {
      if (await pastDeadline()) throw new Error(`the sale deadline passed before ${name} set its highest price: start a new folder`);
      const enc = await withSdk(i, (sdk) => sdk.encrypt({ values: [{ value: BigInt(amounts.levels![name]), type: "euint8" }], contractAddress: L, userAddress: addr }));
      return call(w, { address: L, abi: PRICE_ABI, functionName: "setMaxPrice", args: [enc.encryptedValues[0], enc.inputProof], gas: 700_000n })(gasPrice);
    });
    const contribution = async () => {
      const enc = await withSdk(i, (sdk) => sdk.encrypt({ values: [{ value: BigInt(amounts.contributions[name]), type: "euint64" }], contractAddress: cUsd, userAddress: addr }));
      return {
        address: cUsd,
        abi: WRAPPER_ABI,
        functionName: "confidentialTransferAndCall",
        args: [L, enc.encryptedValues[0], enc.inputProof, "0x"],
        gas: priced ? 4_000_000n : 3_500_000n,
      } as const;
    };
    if (listed) {
      if (i === 0 && !addrs.earlyRefusal) {
        const early = await contribution();
        const earlyRefusal = await refusal({ ...early, abi: [...WRAPPER_ABI, ...parseAbi(["error NotOnWhitelist()"])], account: addr });
        if (earlyRefusal !== "NotOnWhitelist") throw new Error(`a wallet that had not joined was not refused as expected: ${earlyRefusal}`);
        addrs = { ...addrs, whitelist: WHITELIST_ADDRESS, earlyRefusal };
        run.writeJson("addresses.json", addrs);
      }
      await run.tx(`${name}.join`, name, async (gasPrice) => {
        if (await pastDeadline()) throw new Error(`the sale deadline passed before ${name} joined: start a new folder`);
        return call(w, await joinCall(L, codes, members[i].secret, addr))(gasPrice);
      });
    }
    await run.tx(`${name}.contribute`, name, async (gasPrice) => {
      if (await pastDeadline()) throw new Error(`the sale deadline passed before ${name} contributed: start a new folder`);
      return call(w, await contribution())(gasPrice);
    });
  });
  if (listed && !existsSync(run.file("list-checked.txt"))) {
    await checkList(run, L, members, wallets.map((w) => w.account!.address), creatorAddr, String(addrs.earlyRefusal));
  }

  // 3. Close, finalize with the public total, and then either unwrap and launch or refund.
  await waitUntil(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "saleDeadline" }), "sale deadline");
  if (byKeeper) {
    const created = await publicClient.getTransactionReceipt({ hash: run.steps.find((s) => s.step === "create")!.hash });
    await settledByKeeper(run, L, created.blockNumber);
    if (priced) await checkPricesSealed(run, L, wallets.map((w) => w.account!.address), creatorSdk, fails);
    else {
      const total = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" });
      if (total !== Object.values(amounts.contributions).reduce((sum, v) => sum + BigInt(v), 0n)) throw new Error("the opened value is not the sum of the contributions");
    }
  } else {
    if (!addrs.sealedTotalHandle) {
      // The running total. close() replaces it with a new value, zero after a failed raise, and opens only that one.
      addrs = { ...addrs, sealedTotalHandle: await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "totalRaised" }) };
      run.writeJson("addresses.json", addrs);
    }
    await run.tx("close", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n }));
    await run.tx("finalize", "creator", async (gasPrice) => {
      const totalHandle = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "totalRaised" });
      const dec = await decryptPublic(creatorSdk, [totalHandle], "total");
      const plainTotal = clearOf(dec, totalHandle, "total");
      const expectedTotal = fails ? 0n : Object.values(amounts.contributions).reduce((acc, v) => acc + BigInt(v), 0n);
      if (plainTotal !== expectedTotal) throw new Error(`the opened value is not ${fails ? "zero" : "the sum of the contributions"}`);
      return call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "finalize", args: [plainTotal, dec.decryptionProof], gas: 2_000_000n })(gasPrice);
    });
  }

  const writeAddresses = (extra: Record<string, unknown>) => {
    addrs = { ...addrs, ...extra };
    run.writeJson("addresses.json", addrs);
  };

  if (!fails && !byKeeper) {
    const state = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "state" });
    const expected = mode === "abort" ? State.Refunding : State.Launched;
    if (state !== State.Unwrapping && state !== expected) throw new Error(`unexpected state ${state} for ${mode}`);
    await run.tx("finalizeUnwrap", "creator", async (gasPrice) => {
      const reqId = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
      const dec2 = await decryptPublic(creatorSdk, [reqId], "unwrap");
      return call(creator, {
        address: cUsd,
        abi: WRAPPER_ABI,
        functionName: "finalizeUnwrap",
        args: [reqId, clearOf(dec2, reqId, "unwrap"), dec2.decryptionProof],
        gas: 1_500_000n,
      })(gasPrice);
    });
    if (mode === "abort") {
      const launcher = { address: L, abi: LAUNCHER_ABI } as const;
      const [finalizedAt, delay, block] = await Promise.all([
        publicClient.readContract({ ...launcher, functionName: "finalizedAt" }),
        publicClient.readContract({ ...launcher, functionName: "ABORT_LAUNCH_DELAY" }),
        publicClient.getBlock({ blockTag: "latest" }),
      ]);
      const recorded = run.steps.find((s) => s.step === "abortLaunch");
      const next = await prepareAbort(state, recorded?.status, { finalizedAt, delay, now: block.timestamp },
        () => publicClient.simulateContract({
          ...launcher, functionName: "launch", account: creator.account, gas: LAUNCH_GAS_LIMIT, blockNumber: block.number,
        }));
      if (next.action !== "resume") {
        run.writeJson("abort.json", { simulation: "reverted", block: block.number.toString(), abortableAt: next.opens.toString() });
      }
      if (next.action === "wait") {
        run.markdown();
        console.log(`NOT YET: repeat the same command at chain time ${next.opens} or later`);
        creatorSdk.terminate();
        process.exitCode = 3;
        return;
      }
      if (!caller || caller.account!.address !== addrs.abortCaller) throw new Error("Missing original third-party caller");
      await run.tx("caller.fundGas", "creator", (gasPrice) =>
        creator.sendTransaction({ to: caller.account!.address, value: parseEther("0.001"), gasPrice } as never),
      );
      await run.tx("abortLaunch", "caller", call(caller, { ...launcher, functionName: "abortLaunch", gas: 1_500_000n }));
    }
  }

  if (fails || mode === "abort") {
    const state = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "state" });
    if (state !== State.Refunding) throw new Error(`state is ${state}, expected Refunding`);
    for (let i = 0; i < n; i++) {
      await run.tx(`${names[i]}.refund`, names[i], call(wallets[i], { address: L, abi: LAUNCHER_ABI, functionName: "refund", gas: 3_000_000n }));
      const done = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "refunded", args: [wallets[i].account!.address] });
      if (!done) throw new Error(`${names[i]} refund() succeeded but refunded() is false`);
    }
    // Each wallet decrypts its own balance: after the refund it must hold what it wrapped. Only yes or no is written.
    const lines: string[] = [];
    for (let i = 0; i < n; i++) {
      const addr = wallets[i].account!.address;
      const handle = (await publicClient.readContract({
        address: cUsd,
        abi: parseAbi(["function confidentialBalanceOf(address) view returns (bytes32)"]),
        functionName: "confidentialBalanceOf",
        args: [addr],
      })) as Hex;
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: cUsd }]));
      const restored = BigInt(clear[handle] as bigint) === BigInt(amounts.wraps[names[i]]);
      lines.push(`${names[i]}: balance equals what it wrapped, so the refund restored it: ${restored ? "yes" : "NO"}`);
      if (!restored) process.exitCode = 1;
    }
    writeFileSync(run.file("balances-restored.txt"), `${lines.join("\n")}\n`);
    console.log(lines.join("\n"));
    writeAddresses({});
    if (fails && !priced) await checkTotalSealed(run, L, creatorSdk, addrs.sealedTotalHandle as Hex);
    if (process.exitCode) throw new Error("a refund check failed; see the .txt files in the run folder");
    console.log("[proven] the raise ended in Refunding and every wallet's balance was restored");
  } else {
    if (!byKeeper) await run.tx("launch", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "launch", gas: LAUNCH_GAS_LIMIT }));
    const [token, shareToken, taxVault] = await Promise.all([
      publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
      publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "shareToken" }),
      publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "taxVault" }),
    ]);
    writeAddresses({ token, shareToken, taxVault });
    await forEachLimit(n, atOnce, async (i) => {
      const addr = wallets[i].account!.address;
      await run.tx(`${names[i]}.claimTo`, names[i], call(wallets[i], { address: L, abi: LAUNCHER_ABI, functionName: "claimTo", args: [addr], gas: 3_000_000n }));
      if (!(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "claimed", args: [addr] }))) {
        throw new Error(`${names[i]} claimTo succeeded but claimed() is false`);
      }
    });
    // Each wallet decrypts its own share balance and the plain figure goes to the git-ignored amounts file, so that
    // check-no-amount-leak.ts also scans for the share amounts. Nothing is printed.
    const shares: Record<string, string> = { ...(amounts.shares ?? {}) };
    await forEachLimit(n, atOnce, async (i) => {
      if (shares[names[i]]) return;
      const handle = (await publicClient.readContract({
        address: shareToken as Address,
        abi: parseAbi(["function confidentialBalanceOf(address) view returns (bytes32)"]),
        functionName: "confidentialBalanceOf",
        args: [wallets[i].account!.address],
      })) as Hex;
      const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: shareToken as Address }]));
      const share = BigInt(clear[handle] as bigint);
      if (share || !priced) shares[names[i]] = share.toString(); // the leak check looks for amounts, and a zero is not one
    });
    amounts.shares = shares;
    run.writeJson("amounts.private.json", amounts);
    if (minContributors > 0 && !priced) {
      const count = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "nonzeroCount" });
      const [open, outcome] = [await isPublic(count), await tryToOpen(creatorSdk, count)];
      const lines = [
        `Zama's access list keeps the number of counted wallets closed: ${open ? "NO" : "yes"}`,
        `public decryption of the number of counted wallets: ${outcome}`,
      ];
      writeFileSync(run.file("count-sealed.txt"), `${lines.join("\n")}\n`);
      console.log(lines.join("\n"));
      if (open || outcome !== "refused") throw new Error("the wallet count is not sealed");
    }
    if (mode === "oversubscribed") {
      const [excess, total] = await Promise.all([
        publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "excessUnits" }),
        publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
      ]);
      if (excess === 0n || total - excess !== hardCap) throw new Error("the pool did not take exactly the hard cap");
      const lines = ["the pool took exactly the hard cap: yes"];
      for (let i = 0; i < n; i++) {
        const handle = (await publicClient.readContract({
          address: cUsd,
          abi: parseAbi(["function confidentialBalanceOf(address) view returns (bytes32)"]),
          functionName: "confidentialBalanceOf",
          args: [wallets[i].account!.address],
        })) as Hex;
        const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: cUsd }]));
        const put = BigInt(amounts.contributions[names[i]]);
        const right = BigInt(clear[handle] as bigint) === BigInt(amounts.wraps[names[i]]) - put + (put * excess) / total;
        lines.push(`${names[i]}: got back exactly its part of what the pool did not take: ${right ? "yes" : "NO"}`);
        if (!right) process.exitCode = 1;
      }
      writeFileSync(run.file("excess-returned.txt"), `${lines.join("\n")}\n`);
      console.log(lines.join("\n"));
      if (process.exitCode) throw new Error("the excess was not returned as expected");
    }
    console.log(`[proven] launched ${token}; ${n} wallets claimed their shares`);
    if (mode === "price") {
      const [demand, reservedUnits, clearingLevel] = await Promise.all([
        publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
        publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
        publicClient.readContract({ address: L, abi: PRICE_ABI, functionName: "clearingLevel" }),
      ]);
      const plain = names.map((name) => ({ amount: BigInt(amounts.contributions[name]), level: amounts.levels![name] }));
      const end = clearingOf({ ...drawn, minRaise, hardCap, walletCap, minContributors }, plain);
      if (end?.level !== clearingLevel || end.demand !== demand) throw new Error("the raise did not settle at the price the wallets' own numbers give");
      const raise = { minRaise, hardCap, revealedTotal: demand, priced, clearingLevel, reservedUnits, creatorBps: 0 };
      const lines = [`the price and the demand are what the wallets' own numbers give: yes`];
      const bought: Record<string, string> = {};
      for (let i = 0; i < n; i++) {
        // The balance right after the claim, so that a dividend taken since does not change the answer.
        const { blockNumber } = await publicClient.getTransactionReceipt({ hash: run.steps.find((s) => s.step === `${names[i]}.claimTo`)!.hash });
        const handle = await publicClient.readContract({ address: cUsd, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [wallets[i].account!.address], blockNumber });
        const clear = await withSdk(i, (sdk) => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: cUsd }]));
        const mine = priceOutcome(raise, plain[i]);
        const right = BigInt(shares[names[i]] ?? 0) === mine.tokens
          && BigInt(clear[handle] as bigint) === BigInt(amounts.wraps[names[i]]) - plain[i].amount + mine.back;
        if (mine.bought) bought[names[i]] = amounts.contributions[names[i]];
        lines.push(`${names[i]}: one claim gave it exactly the tokens and the money back that its hidden limit entitles it to: ${right ? "yes" : "NO"}`);
      }
      lines.push(`${Object.keys(bought).length} of ${n} wallets bought. ${n - Object.keys(bought).length} had set a lower price, got no tokens and got all of its money back.`);
      writeFileSync(run.file("claims-checked.txt"), `${lines.join("\n")}\n`);
      console.log(lines.join("\n"));
      if (lines.some((line) => line.endsWith("NO"))) throw new Error("a claim is not the expected part; see claims-checked.txt");
      amounts.dividends ??= {};
      const save = () => run.writeJson("amounts.private.json", amounts);
      await payDividends(run, wallets, names, token as Address, taxVault as Address, bought, amounts.dividends, save, withSdk);
    }
    if (mode === "dividends" || listed) {
      const [reserved, total] = await Promise.all((["reservedUnits", "revealedTotal"] as const)
        .map((functionName) => publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName })));
      const right = names.map((name) => BigInt(shares[name]) === (BigInt(amounts.contributions[name]) * reserved) / total);
      writeFileSync(run.file("shares-checked.txt"), `${names.map((name, i) => `${name}: holds exactly its part of the token: ${right[i] ? "yes" : "NO"}`).join("\n")}\n`);
      if (right.includes(false)) throw new Error("a share is not the expected part; see shares-checked.txt");
      amounts.dividends ??= {};
      const save = () => run.writeJson("amounts.private.json", amounts);
      await payDividends(run, wallets, names, token as Address, taxVault as Address, amounts.contributions, amounts.dividends, save, withSdk);
    }
  }
  if (listed) {
    const spots = await codesOnChain(run, codes);
    const line = `no member's code is in any of the ${run.steps.length} transactions of the whole run or their logs: ${spots.length ? "NO" : "yes"}`;
    const lines = readFileSync(run.file("list-checked.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("no member's code"));
    writeFileSync(run.file("list-checked.txt"), `${[...lines.slice(0, -1), line, lines.at(-1)].join("\n")}\n`);
    if (spots.length) throw new Error("a member's code is on chain; see list-checked.txt");
  }

  run.markdown();
  creatorSdk.terminate();
  console.log(`record written to ${run.dir}. Next: tsx scripts/check-no-amount-leak.ts ${run.dir}`);
}

const MODES: Mode[] = ["launch", "refund", "abort", "crowd", "crowd-miss", "large-crowd", "oversubscribed", "dividends", "whitelist", "price", "price-miss"];
const [mode, dir, wallets = "3", seconds = "300"] = process.argv.slice(2);
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key || !dir || !MODES.includes(mode as Mode)) {
  console.error(`usage: PRIVATE_KEY=0x... tsx scripts/evidence-run.ts <${MODES.join("|")}> <run-dir> [wallets=3] [saleSeconds=300]`);
  process.exit(2);
}
main(mode as Mode, dir, Number(wallets), Number(seconds), key as Hex)
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    // viem puts the call arguments in `message`, and an argument here can be a wrap amount: print the short form only.
    const short = (err as { shortMessage?: string }).shortMessage;
    console.error(short ?? (err instanceof Error ? err.message.split("\n")[0] : String(err).split("\n")[0]));
    process.exit(1);
  });
