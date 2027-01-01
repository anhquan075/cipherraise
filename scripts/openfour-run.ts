// A recorded three-wallet run of the OpenFour launcher variant on BSC Testnet (chain 97): contribute with encrypted
// amounts, close, reveal, unwrap, then `launch(createArgs, signature)` creates a token on OUR fork of OpenFour's Core
// and buys with the whole total, and every wallet claims an encrypted share.
//
//   PRIVATE_KEY=0x... tsx scripts/openfour-run.ts <run-dir> [wallets=3] [saleSeconds=180] [sealed|refund|over]
//
// "sealed" uses the preset with CipherRaise's own two modules (scripts/openfour-register-modules.ts, run first) and a
// minimum crowd of three. After the launch it reads what Core made the modules do (modules-checked.txt). It then creates a
// second, empty token on the same preset, linked to the same launcher, and sends a buy from an outside wallet, which Core
// must refuse. It also sends a token whose two modules name different raises, which our preset validator must refuse.
// The second token is needed because launch() creates and sells out the raise's own token in one transaction,
// so by the time anyone else could buy it there is nothing left on its curve.
//
// "refund" stays under the minimum: the contract opens a zero, the total stays sealed and everyone is refunded.
// "over" goes above the hard cap: the pool takes the cap and the rest goes back with the leftover.
//
// PRIVATE_KEY is the CipherRaise deployer. It creates the raise, pays the test wallets' gas, and is `Core.signer` on our
// fork, so it signs the `createToken` arguments. A different wallet (wallet1) sends `launch`, to show anyone can.
// Files in <run-dir> follow scripts/evidence-run.ts: addresses.json and transactions.json are safe to commit;
// accounts.private.json and amounts.private.json are git-ignored (*.private.json). Amounts are never printed, and the
// checks below print yes or no only. The run resumes where it stopped when started again with the same folder.
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  decodeErrorResult,
  decodeEventLog,
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  http,
  keccak256,
  parseAbi,
  parseAbiParameters,
  padHex,
  parseEther,
  toFunctionSelector,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { blobsHash, MODULES, SEALED_PRESET_ID, SEALED_TERMS, sealedBlobs } from "./openfour-modules.ts";
import { OPENFOUR_FACTORY_ABI, OPENFOUR_TEMPLATE } from "../apps/web/src/lib/openfour.ts";
import { evidenceWallets } from "./evidence-wallets.ts";
import { raiseAmountFor, verifyFactoryLauncher } from "./openfour-sign-launch.ts";
import { gasPriceWithFloor, LAUNCH_GAS_LIMIT } from "../supabase/functions/_shared/keeper-decision.ts";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const wbnb = deployments.flap.wbnb as Address;
const cWbnb = deployments.cipherraise.confidentialWbnbToken as Address;
const of = deployments.openfour as { core: Address; launcherFactory: Address; wbnbQuoteAdapter: Address; shareTokenDeployer: Address };
if (!of?.launcherFactory) throw new Error("contracts/deployments/bsc-testnet.json has no `openfour` section yet: deploy first");

const CORE_ABI = parseAbi([
  "function signer() view returns (address)",
  "function createToken(bytes createArgs, bytes signature) payable returns (address token)",
  "function buy(address token, uint256 amount, uint256 maxPayAmount, uint256 options, bytes proof) payable",
  "function tokens(address) view returns (uint32 version, address creator, uint256 presetId, address token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address tokenModule, address customData, uint256 createBlock, bool exists, bool paused, bool antiSniperEnabled)",
  "event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)",
]);
const REGISTRY_ABI = parseAbi([
  "function getPreset(uint256) view returns ((uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author))",
]);
const TRADE_MODULE_ABI = parseAbi([
  "error OnlyLinkedLauncher(address trader, address expected)",
  "function linkedLauncher() view returns (address)",
  "function boundToken() view returns (address)",
  "function fourCore() view returns (address)",
  "function descriptor() view returns (bytes8 tagId, string tag, string version)",
  "function evaluate((address token, address trader, uint256 amount, bool isBuy, uint256 timestamp, uint256 blockNumber, uint256 remainingForSale, uint256 totalRaised, uint256 curveQuote, bytes proof) ctx) view returns ((bool allowed, uint256 minAmount, uint256 maxAmount, (address recipient, uint16 bps)[] fees, bytes revertData))",
]);
const DATA_MODULE_ABI = parseAbi([
  "function token() view returns (address)",
  "function linkedLauncher() view returns (address)",
  "function factory() view returns (address)",
  "function tradeCount() view returns (uint256)",
  "function migrated() view returns (bool)",
  "function migrationRemainingForSale() view returns (uint256)",
  "function descriptor() view returns (bytes8 tagId, string tag, string version)",
]);
const VALIDATOR_ABI = parseAbi([
  "error DifferentRaises(address tradeLauncher, address dataLauncher)",
  "function factory() view returns (address)",
]);
/** Another raise of the same factory (Run 25), so that only the mismatch can be what the validator refuses. */
const OTHER_RAISE = "0x98118371cFDdF796f30F9571d123E8a9b4B9d393" as Address;
/** What this fork's Core answers when a trade module refuses a buy. It does not pass on the module's own reason. */
const TRADE_REJECTED = toFunctionSelector("CoreErrTradeRejected()");
const LAUNCHER_ABI = parseAbi([
  "function maxSupply() view returns (uint256)",
  "function saleAmount() view returns (uint256)",
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function totalRaised() view returns (bytes32)",
  "function unwrapRequestId() view returns (bytes32)",
  "function shareToken() view returns (address)",
  "function launchedToken() view returns (address)",
  "function revealedTotal() view returns (uint64)",
  "function reservedUnits() view returns (uint64)",
  "function reservedTokens() view returns (uint256)",
  "function claimed(address) view returns (bool)",
  "function leftoverUnits() view returns (uint64)",
  "function leftoverWei() view returns (uint256)",
  "function leftoverClaimed(address) view returns (bool)",
  "function close()",
  "function nonzeroCount() view returns (bytes32)",
  "function excessUnits() view returns (uint64)",
  "function refund()",
  "function refunded(address) view returns (bool)",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function launch(bytes createArgs, bytes signature)",
  "function claimTo(address recipient)",
  "function claimLeftoverTo(address recipient)",
]);
const WBNB_ABI = parseAbi(["function deposit() payable", "function approve(address spender, uint256 amount) returns (bool)"]);
const WRAPPER_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
]);
const CREATE_ARGS_TYPE = parseAbiParameters(
  "(uint256 requestId, uint256 presetId, uint256 validTimestamp, uint256 createFee, uint256 presaleQuote, bool antiSniperEnabled, address partner, (string name, string symbol, string tokenUri, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, bytes32 tokenSalt, bytes tokenParams, bytes vaultParams, bytes curveParams, bytes tradeParams, bytes migrateParams, bytes customDataParams) initParams)",
);
// Confidential units have 6 decimals; WBNB has 18. The raise is small on purpose: the deployer holds little tBNB.
const WALLET_CAP = 2_000n; // 0.002 WBNB, the wallet limit and the hard cap
const MIN_RAISE = 1_000n; // 0.001 WBNB
const RATE = 1_000_000_000_000n;
/** The public terms of each kind of run and the range one wallet's amount is drawn from, in 6-decimal units. */
const PLAIN_TERMS = {
  refund: { minRaise: 3_000n, hardCap: 4_000n, walletCap: 1_500n, minContributors: 3, contribution: { lo: 300n, hi: 900n } },
  over: { minRaise: MIN_RAISE, hardCap: WALLET_CAP, walletCap: 1_500n, minContributors: 3, contribution: { lo: 800n, hi: 1_400n } },
} as const;
// Two more module contracts and their hooks: 10.6M gas on a local fork. BSC accepts at most 16,777,216 per transaction.
const SEALED_LAUNCH_GAS = 15_000_000n;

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
  /** "refused": the step was sent to be refused, and Core refused it. */
  status: "sent" | "ok" | "failed" | "refused";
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
    writeFileSync(this.file(name), `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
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

  /** Sends a transaction that must be refused, once, and records it as "refused". Success is an error. */
  async refused(step: string, label: string, send: (gasPrice: bigint) => Promise<Hex>) {
    let known = this.steps.find((s) => s.step === step);
    if (!known) {
      const hash = await send(gasPriceWithFloor(await publicClient.getGasPrice()));
      known = { step, wallet: label, hash, status: "sent", at: new Date().toISOString() };
      this.steps.push(known);
      this.save();
    }
    const receipt = await publicClient.waitForTransactionReceipt({ hash: known.hash });
    if (receipt.status !== "reverted") throw new Error(`${step} went through, but Core had to refuse it (tx=${known.hash})`);
    known.status = "refused";
    this.save();
    console.log(`[refused as expected] ${step}: ${known.hash}`);
    return receipt;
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

async function waitUntil(ts: bigint, label: string) {
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= ts) return;
    console.log(`[wait] ${label}: ${ts - now}s left`);
    await sleep(Math.min(Number(ts - now) * 1000, 5000));
  }
}

async function decryptPublic(sdk: ZamaSDK, handle: Hex, label: string) {
  for (let attempt = 1; attempt <= 16; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues([handle]);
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

/** A contract write, as the function `Run.tx` calls with the gas price it chose. */
const call = (wallet: Wallet, params: Record<string, unknown>) => (gasPrice: bigint) =>
  wallet.writeContract({ ...params, gasPrice } as never);

// ---- the sealed modules ------------------------------------------------------------------------------------------

type CreateArgs = Parameters<typeof encodeAbiParameters<typeof CREATE_ARGS_TYPE>>[1][0];

/** Reads what Core made of the modules on the launched token, then has an outside wallet's buy refused on an open curve. */
async function checkModules(
  run: Run,
  { L, token, creator, outsider, openArgs, signed }: {
    L: Address; token: Address; creator: Wallet; outsider: Wallet; openArgs: CreateArgs;
    signed: (a: CreateArgs, caller: Address) => Promise<readonly [Hex, Hex]>;
  },
) {
  const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
  const lines: string[] = [];
  const check = (what: string, ok: boolean) => {
    lines.push(`${what}: ${ok ? "yes" : "NO"}`);
    if (!ok) process.exitCode = 1;
  };
  const modulesOf = async (t: Address) => {
    const row = await publicClient.readContract({ address: of.core, abi: CORE_ABI, functionName: "tokens", args: [t] });
    return { trade: row[12], data: row[15], saleAmount: row[7] };
  };
  const trade = (address: Address, functionName: string) => publicClient.readContract({ address, abi: TRADE_MODULE_ABI, functionName } as never) as Promise<unknown>;
  const data = (address: Address, functionName: string) => publicClient.readContract({ address, abi: DATA_MODULE_ABI, functionName } as never) as Promise<unknown>;

  const m = await modulesOf(token);
  check("Core gave the token our trade module, bound to this token, this Core and this launcher",
    ((await trade(m.trade, "descriptor")) as string[])[1] === MODULES.trade.tag && same(await trade(m.trade, "boundToken"), token) &&
    same(await trade(m.trade, "fourCore"), of.core) && same(await trade(m.trade, "linkedLauncher"), L));
  check("Core gave the token our custom-data module, which names this launcher and our factory",
    ((await data(m.data, "descriptor")) as string[])[1] === MODULES.customData.tag && same(await data(m.data, "token"), token) &&
    same(await data(m.data, "linkedLauncher"), L) && same(await data(m.data, "factory"), of.launcherFactory));
  check("Core called afterHook for the launcher's buy, the only trade", (await data(m.data, "tradeCount")) === 1n);
  check("Core called onMigrate with nothing left for sale", (await data(m.data, "migrated")) === true && (await data(m.data, "migrationRemainingForSale")) === 0n);

  // The open curve: the same preset and the same linked launcher, with no buy.
  const creatorAddr = creator.account!.address;
  const created = await run.tx("openCurve.createToken", "creator", async (gasPrice) =>
    call(creator, { address: of.core, abi: CORE_ABI, functionName: "createToken", args: await signed(openArgs, creatorAddr), gas: 12_000_000n })(gasPrice));
  let openToken: Address | undefined;
  for (const log of created.logs) {
    if (!same(log.address, of.core)) continue;
    try {
      const d = decodeEventLog({ abi: CORE_ABI, data: log.data, topics: log.topics });
      if (d.eventName === "TokenCreated") openToken = d.args.token;
    } catch {
      /* another event */
    }
  }
  if (!openToken) throw new Error("TokenCreated event not found");

  // The same token, except that its custom-data module names another real raise.
  const registry = deployments.openfour.registry as Address;
  const preset = await publicClient.readContract({ address: registry, abi: REGISTRY_ABI, functionName: "getPreset", args: [SEALED_PRESET_ID] });
  check("the preset uses our validator, which trusts only our factory", same(preset.validator, deployments.openfour.nativeModules.presetValidator) &&
    same(await publicClient.readContract({ address: preset.validator, abi: VALIDATOR_ABI, functionName: "factory" }), of.launcherFactory));
  check("the other raise is a real one from our factory",
    await publicClient.readContract({ address: of.launcherFactory, abi: parseAbi(["function isLauncher(address) view returns (bool)"]), functionName: "isLauncher", args: [OTHER_RAISE] }));
  const mismatch = { ...openArgs, requestId: openArgs.requestId + 1n, initParams: { ...openArgs.initParams, customDataParams: sealedBlobs(OTHER_RAISE, of.launcherFactory).customDataParams } };
  const badCreate = { address: of.core, abi: CORE_ABI, functionName: "createToken", args: await signed(mismatch, creatorAddr) } as const;
  const refusedWith = await publicClient.call({ account: creatorAddr, to: of.core, data: encodeFunctionData(badCreate) }).then(() => null, (err) => {
    const data = (err as { walk?: (f: (e: unknown) => boolean) => { data?: Hex } | null }).walk?.((e) => typeof (e as { data?: unknown }).data === "string")?.data;
    return data ? decodeErrorResult({ abi: VALIDATOR_ABI, data }) : null;
  });
  check("the validator gives the reason: DifferentRaises(this raise, the other raise) (simulated)",
    refusedWith?.errorName === "DifferentRaises" && same(refusedWith.args[0], L) && same(refusedWith.args[1], OTHER_RAISE));
  const badReceipt = await run.refused("mismatched.createToken", "creator", call(creator, { ...badCreate, gas: 12_000_000n }));
  check("the token with mismatched modules was sent and refused on chain", badReceipt.status === "reverted");

  const who = outsider.account!.address;
  await run.tx("outsider.fund", "creator", (gasPrice) => creator.sendTransaction({ to: who, value: parseEther("0.003"), gasPrice } as never));
  const amount = 10n ** 24n; // one million of eight billion for sale
  const buy = { address: of.core, abi: CORE_ABI, functionName: "buy", args: [openToken, amount, parseEther("0.001"), 0n, "0x"], value: parseEther("0.001") } as const;
  // Simulated: one buy paid in WBNB (as a launcher pays), given the same balance and allowance whoever sends it. Only the
  // sender differs. The launcher contract cannot be made to send this, so its side is a simulation and is labelled as one.
  const mapping = (holder: Address, slot: bigint) => keccak256(encodeAbiParameters(parseAbiParameters("address, uint256"), [holder, slot]));
  const allowanceSlot = (from: Address) => keccak256(encodeAbiParameters(parseAbiParameters("address, bytes32"), [of.core, mapping(from, 4n)]));
  const paid = padHex(toHex(parseEther("0.001")), { size: 32 });
  const answer = async (from: Address) => {
    try {
      await publicClient.call({
        account: from, to: of.core, data: encodeFunctionData(buy),
        stateOverride: [{ address: wbnb, stateDiff: [{ slot: mapping(from, 3n), value: paid }, { slot: allowanceSlot(from), value: paid }] }],
      });
      return "accepted";
    } catch (err) {
      const cause = (err as { walk?: (f: (e: unknown) => boolean) => { data?: unknown } | null }).walk?.((e) => typeof (e as { data?: unknown }).data === "string");
      return String(cause?.data ?? "no reason given");
    }
  };
  check("Core refuses the outside buy with its trade-module error (simulated)", (await answer(who)) === TRADE_REJECTED);
  const receipt = await run.refused("outsider.buy", "outsider", call(outsider, { ...buy, gas: 1_000_000n }));
  check("the outside buy was sent and refused on chain", receipt.status === "reverted");
  const balanceAt = (blockNumber: bigint) => publicClient.getBalance({ address: who, blockNumber });
  check("the outsider kept the money and paid only gas",
    (await balanceAt(receipt.blockNumber)) === (await balanceAt(receipt.blockNumber - 1n)) - receipt.gasUsed * receipt.effectiveGasPrice);
  check("the same simulated buy from the linked launcher is accepted", (await answer(L)) === "accepted");

  const open = await modulesOf(openToken);
  const block = await publicClient.getBlock();
  const evaluate = (trader: Address) => publicClient.readContract({
    address: open.trade, abi: TRADE_MODULE_ABI, functionName: "evaluate",
    args: [{ token: openToken, trader, amount, isBuy: true, timestamp: block.timestamp, blockNumber: block.number, remainingForSale: open.saleAmount, totalRaised: 0n, curveQuote: 0n, proof: "0x" }],
  });
  const refusal = await evaluate(who);
  const reason = decodeErrorResult({ abi: TRADE_MODULE_ABI, data: refusal.revertData });
  check("the module itself gives the reason: OnlyLinkedLauncher(outsider, launcher)",
    !refusal.allowed && reason.errorName === "OnlyLinkedLauncher" && same(reason.args[0], who) && same(reason.args[1], L));
  writeFileSync(run.file("modules-checked.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  return openToken;
}

/** A failed raise: every wallet takes its refund and checks its own balance. Only yes or no is written. */
async function refundEveryone(run: Run, L: Address, wallets: Wallet[], names: string[], sdks: ZamaSDK[], wraps: Record<string, string>) {
  const lines: string[] = [];
  const revealed = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "revealedTotal" });
  lines.push(`the only value the contract opened is zero: ${revealed === 0n ? "yes" : "NO"}`);
  if (revealed !== 0n) process.exitCode = 1;
  for (let i = 0; i < wallets.length; i++) {
    const addr = wallets[i].account!.address;
    await run.tx(`${names[i]}.refund`, names[i], call(wallets[i], { address: L, abi: LAUNCHER_ABI, functionName: "refund", gas: 3_000_000n }));
    if (!(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "refunded", args: [addr] }))) {
      throw new Error(`${names[i]} refund succeeded but refunded() is false`);
    }
    const handle = (await publicClient.readContract({ address: cWbnb, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] })) as Hex;
    const clear = await sdks[i].decryption.decryptValues([{ encryptedValue: handle, contractAddress: cWbnb }]);
    const ok = BigInt(clear[handle] as bigint) === BigInt(wraps[names[i]]);
    lines.push(`${names[i]}: balance equals what it wrapped, so the refund restored it: ${ok ? "yes" : "NO"}`);
    if (!ok) process.exitCode = 1;
  }
  writeFileSync(run.file("balances-restored.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  run.markdown();
}

// ---- the run -----------------------------------------------------------------------------------------------------

type Variant = "sealed" | "refund" | "over" | undefined;

async function main(dir: string, n: number, saleSeconds: number, pk: Hex, variant: Variant) {
  const sealed = variant === "sealed";
  if (!Number.isSafeInteger(n) || n < 2 || n > 20) throw new Error("use 2 to 20 wallets");
  if (!Number.isSafeInteger(saleSeconds) || saleSeconds < 60 || saleSeconds > 2592000) throw new Error("invalid sale duration");
  const drawn = sealed ? SEALED_TERMS : variant ? PLAIN_TERMS[variant] : undefined;
  if (drawn && n !== drawn.minContributors) throw new Error(`this run uses ${drawn.minContributors} wallets`);
  const terms = drawn ?? { minRaise: MIN_RAISE, hardCap: WALLET_CAP, walletCap: WALLET_CAP, minContributors: 0 };
  if (await publicClient.getChainId() !== chain.id) throw new Error("expected BSC testnet (97)");
  const run = new Run(resolve(dir));
  const creator = walletFor(pk);
  const creatorAddr = creator.account!.address;

  const meta = { venue: "openfour-fork", factory: of.launcherFactory, wallets: n, saleSeconds, ...(sealed ? { preset: SEALED_PRESET_ID.toString() } : variant ? { variant } : {}) };
  const savedMeta = run.readJson<typeof meta | undefined>("run.json", undefined);
  if (savedMeta && JSON.stringify(savedMeta) !== JSON.stringify(meta)) {
    throw new Error(`${dir} was started as ${JSON.stringify(savedMeta)}, not ${JSON.stringify(meta)}; use a new folder`);
  }
  run.writeJson("run.json", meta);

  // The signer of createToken must be our deployer, or launch can never succeed. Check before spending anything.
  const coreSigner = await publicClient.readContract({ address: of.core, abi: CORE_ABI, functionName: "signer" });
  if (coreSigner.toLowerCase() !== creatorAddr.toLowerCase()) throw new Error("the fork Core's signer is not the deployer key");

  // The sealed run has one wallet more: the outside buyer, who never contributes.
  const accounts = evidenceWallets(run.dir, pk, sealed ? n + 1 : n, run.steps.length > 0).map(walletFor);
  const wallets = accounts.slice(0, n);
  const names = wallets.map((_, i) => `wallet${i + 1}`);

  // Every wallet wraps the same amount (the wallet limit), so a public wrap says nothing about a contribution.
  type Amounts = { contributions: Record<string, string>; wraps: Record<string, string> };
  let amounts = run.readJson<Amounts>("amounts.private.json", { contributions: {}, wraps: {} });
  if (Object.keys(amounts.contributions).length !== n) {
    if (run.steps.length) throw new Error("Restore the original amounts before resuming");
    const picks = new Set<bigint>();
    // The total must land between the minimum and the cap, whatever n is: n distinct values in [lo, hi] sum to [n*lo, n*hi].
    const lo = drawn ? Number(drawn.contribution.lo) : Math.ceil((Number(MIN_RAISE) * 1.1) / n);
    const hi = drawn ? Number(drawn.contribution.hi) : Math.floor((Number(WALLET_CAP) * 0.95) / n);
    if (hi - lo + 1 < n) throw new Error(`${n} wallets do not fit between the minimum and the cap`);
    while (picks.size < n) picks.add(BigInt(randomInt(lo, hi + 1)));
    amounts = { contributions: {}, wraps: {} };
    names.forEach((name, i) => {
      amounts.contributions[name] = [...picks][i].toString();
      amounts.wraps[name] = terms.walletCap.toString();
    });
    run.writeJson("amounts.private.json", amounts);
  }

  // The token the raise commits to: the hand-made bondingV1 token's call data, with the supply new raises use.
  const template = decodeAbiParameters(
    CREATE_ARGS_TYPE,
    readFileSync(resolve(here, "fixtures/openfour-bondingV1-create-args.hex"), "utf8").trim() as Hex,
  )[0];
  let addrs = run.readJson<Record<string, unknown>>("addresses.json", {});
  let launcher = addrs.launcher as Address | undefined;
  // The modules' settings name the launcher, and the raise commits to those settings when it is created. So the address
  // is chosen first: it depends only on the creator and this salt, and nobody else can take it.
  if (!addrs.launchSalt) {
    if (launcher) throw new Error("this folder was started by an older version of this script: start a new folder");
    addrs = { ...addrs, launchSalt: toHex(randomBytes(32)) };
    run.writeJson("addresses.json", addrs);
  }
  const salt = addrs.launchSalt as Hex;
  const expected = launcher ?? await publicClient.readContract({ address: of.launcherFactory, abi: OPENFOUR_FACTORY_ABI, functionName: "predictLauncher", args: [creatorAddr, salt] });
  // A raise already created keeps the supply it was created with.
  const [maxSupply, saleAmount] = launcher
    ? await Promise.all((["maxSupply", "saleAmount"] as const).map((functionName) => publicClient.readContract({ address: launcher!, abi: LAUNCHER_ABI, functionName })))
    : [OPENFOUR_TEMPLATE.maxSupply, OPENFOUR_TEMPLATE.saleAmount];
  const ip = { ...template.initParams, maxSupply, saleAmount, ...(sealed ? sealedBlobs(expected, of.launcherFactory) : {}) };
  const presetId = sealed ? SEALED_PRESET_ID : template.presetId;
  const paramsHash = blobsHash(ip);
  const tokenName = sealed ? "CipherRaise Sealed Modules" : "CipherRaise OpenFour";
  const tokenSymbol = sealed ? "CRSEAL" : "CROF";

  // 1. Create the raise from the OpenFour factory.
  if (!launcher) {
    const created = await run.tx("create", "creator", call(creator, {
      address: of.launcherFactory,
      abi: OPENFOUR_FACTORY_ABI,
      functionName: "createDeterministic",
      args: [{
        name: tokenName,
        symbol: tokenSymbol,
        meta: ip.tokenUri,
        minRaise: terms.minRaise,
        hardCap: terms.hardCap,
        walletCap: terms.walletCap,
        saleDuration: saleSeconds,
        quoteAdapter: of.wbnbQuoteAdapter,
        auditor: zeroAddress,
        creatorBps: 0,
        vestingDuration: 0,
        presetId,
        maxSupply: ip.maxSupply,
        saleAmount: ip.saleAmount,
        paramsHash,
        minContributors: terms.minContributors,
      }, salt],
      gas: 3_000_000n,
    }));
    for (const log of created.logs) {
      if (log.address.toLowerCase() !== of.launcherFactory.toLowerCase()) continue;
      try {
        const d = decodeEventLog({ abi: OPENFOUR_FACTORY_ABI, data: log.data, topics: log.topics });
        if (d.eventName === "OpenFourLauncherCreated") launcher = d.args.launcher;
      } catch {
        /* another event */
      }
    }
    if (!launcher) throw new Error("OpenFourLauncherCreated event not found");
    if (launcher.toLowerCase() !== expected.toLowerCase()) throw new Error("the launcher is not at its predicted address");
    addrs = { ...addrs, factory: of.launcherFactory, core: of.core, launcher, wallets: wallets.map((w) => w.account!.address) };
    run.writeJson("addresses.json", addrs);
  }

  const L = launcher as Address;
  const [adapter, core, commitment] = await Promise.all([
    verifyFactoryLauncher(publicClient, L, {
      factory: of.launcherFactory, implementation: deployments.openfour.launcherImplementation,
      factoryBlock: BigInt(deployments.openfour.blockNumber), wbnb,
    }),
    publicClient.readContract({ address: L, abi: parseAbi(["function openFourCore() view returns (address)"]), functionName: "openFourCore" }),
    publicClient.readContract({ address: L, abi: parseAbi(["function paramsHash() view returns (bytes32)"]), functionName: "paramsHash" }),
  ]);
  if (adapter.toLowerCase() !== of.wbnbQuoteAdapter.toLowerCase() || core.toLowerCase() !== of.core.toLowerCase() || commitment !== paramsHash) {
    throw new Error("Unexpected quote adapter, Core or preset commitment");
  }
  const sdks = wallets.map(sdkFor);
  const creatorSdk = sdkFor(creator);
  const deadline = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "saleDeadline" });
  const pastDeadline = async () => (await publicClient.getBlock({ blockTag: "latest" })).timestamp >= deadline;

  // 2. Each wallet: gas and WBNB, wrap, contribute.
  for (let i = 0; i < n; i++) {
    const w = wallets[i];
    const name = names[i];
    const addr = w.account!.address;
    const wrapWei = BigInt(amounts.wraps[name]) * RATE;
    await run.tx(`${name}.fund`, "creator", (gasPrice) =>
      creator.sendTransaction({ to: addr, value: parseEther("0.004") + wrapWei, gasPrice } as never),
    );
    await run.tx(`${name}.deposit`, name, call(w, { address: wbnb, abi: WBNB_ABI, functionName: "deposit", value: wrapWei, gas: 100_000n }));
    await run.tx(`${name}.approve`, name, call(w, { address: wbnb, abi: WBNB_ABI, functionName: "approve", args: [cWbnb, wrapWei], gas: 100_000n }));
    await run.tx(`${name}.wrap`, name, call(w, { address: cWbnb, abi: WRAPPER_ABI, functionName: "wrap", args: [addr, wrapWei], gas: 1_500_000n }));
    const contributed = run.steps.some((x) => x.step === `${name}.contribute` && x.status === "ok");
    if (!contributed && (await pastDeadline())) throw new Error(`the sale deadline passed before ${name} contributed: start a new folder`);
    await run.tx(`${name}.contribute`, name, async (gasPrice) => {
      const enc = await sdks[i].encrypt({ values: [{ value: BigInt(amounts.contributions[name]), type: "euint64" }], contractAddress: cWbnb, userAddress: addr });
      return call(w, {
        address: cWbnb,
        abi: WRAPPER_ABI,
        functionName: "confidentialTransferAndCall",
        args: [L, enc.encryptedValues[0], enc.inputProof, "0x"],
        gas: 3_500_000n,
      })(gasPrice);
    });
  }

  // 3. Close, reveal the total, unwrap.
  await waitUntil(deadline, "sale deadline");
  await run.tx("close", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n }));
  const totalHandle = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "totalRaised" });
  const dec = await decryptPublic(creatorSdk, totalHandle, "total");
  const plainTotal = clearOf(dec, totalHandle, "total");
  const expectedTotal = variant === "refund" ? 0n : Object.values(amounts.contributions).reduce((acc, v) => acc + BigInt(v), 0n);
  if (plainTotal !== expectedTotal) throw new Error(`the opened value is not ${variant === "refund" ? "zero" : "the sum of the contributions"}`);
  if (variant !== "refund" && plainTotal < terms.minRaise) throw new Error("the total is under the minimum: the raise would refund");
  await run.tx("finalize", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "finalize", args: [plainTotal, dec.decryptionProof], gas: 2_000_000n }));
  if (variant === "refund") {
    await refundEveryone(run, L, wallets, names, sdks, amounts.wraps);
    [...sdks, creatorSdk].forEach((sdk) => sdk.terminate());
    return;
  }
  const reqId = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
  const dec2 = await decryptPublic(creatorSdk, reqId, "unwrap");
  await run.tx("finalizeUnwrap", "creator", call(creator, {
    address: cWbnb,
    abi: WRAPPER_ABI,
    functionName: "finalizeUnwrap",
    args: [reqId, clearOf(dec2, reqId, "unwrap"), dec2.decryptionProof],
    gas: 1_500_000n,
  }));

  // 4. Launch. The deployer (Core.signer) signs the createToken arguments for this launcher as the caller; wallet1 sends.
  const excess = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "excessUnits" });
  if ((variant === "over") !== excess > 0n) throw new Error("the excess above the hard cap is not what this run expects");
  const quoteWei = (plainTotal - excess) * RATE; // the pool takes the hard cap at most
  const args = {
    ...template,
    presetId,
    requestId: BigInt(`0x${keccak256(encodePacked(["address", "uint256"], [L, BigInt(Date.now())])).slice(2, 18)}`),
    validTimestamp: BigInt(Math.floor(Date.now() / 1000) + 3600),
    initParams: { ...ip, name: tokenName, symbol: tokenSymbol, raiseAmount: raiseAmountFor(plainTotal, terms.hardCap, RATE), quoteAsset: wbnb },
  };
  const signed = async (a: typeof args, caller: Address) => {
    const createArgs = encodeAbiParameters(CREATE_ARGS_TYPE, [a]);
    const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", 97n, caller, keccak256(createArgs)]));
    return [createArgs, await creator.signMessage({ account: creator.account!, message: { raw: digest } })] as const;
  };
  await run.tx("launch", names[0], call(wallets[0], { address: L, abi: LAUNCHER_ABI, functionName: "launch", args: await signed(args, L), gas: sealed ? SEALED_LAUNCH_GAS : LAUNCH_GAS_LIMIT }));

  const [token, shareToken, reservedUnits, reservedTokens] = await Promise.all([
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "shareToken" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "reservedTokens" }),
  ]);
  addrs = { ...addrs, token, shareToken };
  run.writeJson("addresses.json", addrs);

  if (sealed) {
    const openToken = await checkModules(run, { L, token, creator, outsider: accounts[n], openArgs: { ...args, requestId: args.requestId + 1n, initParams: { ...args.initParams, name: "CipherRaise Open Curve Test", symbol: "CROPEN" } }, signed });
    addrs = { ...addrs, openCurveToken: openToken, outsider: accounts[n].account!.address };
    run.writeJson("addresses.json", addrs);
  }

  // 5. Each wallet claims to its own address, then decrypts its own share. Only yes or no is printed.
  const lines: string[] = [];
  for (let i = 0; i < n; i++) {
    const addr = wallets[i].account!.address;
    await run.tx(`${names[i]}.claimTo`, names[i], call(wallets[i], { address: L, abi: LAUNCHER_ABI, functionName: "claimTo", args: [addr], gas: 3_000_000n }));
    if (!(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "claimed", args: [addr] }))) {
      throw new Error(`${names[i]} claimTo succeeded but claimed() is false`);
    }
    const handle = (await publicClient.readContract({ address: shareToken, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] })) as Hex;
    const clear = await sdks[i].decryption.decryptValues([{ encryptedValue: handle, contractAddress: shareToken }]);
    const share = BigInt(clear[handle] as bigint);
    const expected = (BigInt(amounts.contributions[names[i]]) * BigInt(reservedUnits)) / plainTotal;
    const ok = share === expected && share > 0n;
    lines.push(`${names[i]}: share equals floor(contribution x reserved units / total) and is above zero: ${ok ? "yes" : "NO"}`);
    if (!ok) process.exitCode = 1;
  }
  writeFileSync(run.file("shares-checked.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));

  // 6. The buy sold the curve out, so Core handed part of the budget back. Each wallet claims its share of that quote
  // (as cWBNB) and checks it: the wallet's cWBNB balance must equal what it wrapped, less what it contributed, plus
  // floor(contribution x leftover units / total). Only yes or no is printed.
  const leftoverUnits = (await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "leftoverUnits" })) as bigint;
  const leftoverWei = (await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "leftoverWei" })) as bigint;
  const leftoverLines: string[] = [`the buy sold the curve out and handed back leftover quote: ${leftoverWei > 0n ? "yes" : "NO"}`];
  if (leftoverUnits === 0n || leftoverUnits !== leftoverWei / RATE + excess || leftoverWei >= quoteWei || !reservedTokens) {
    throw new Error("No distributable return or inconsistent launch totals");
  }
  let distributed = 0n;
  for (let i = 0; i < n && leftoverUnits > 0n; i++) {
    const addr = wallets[i].account!.address;
    await run.tx(`${names[i]}.claimLeftoverTo`, names[i], call(wallets[i], { address: L, abi: LAUNCHER_ABI, functionName: "claimLeftoverTo", args: [addr], gas: 3_000_000n }));
    if (!(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "leftoverClaimed", args: [addr] }))) {
      throw new Error(`${names[i]} claimLeftoverTo succeeded but leftoverClaimed() is false`);
    }
    const handle = (await publicClient.readContract({ address: cWbnb, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] })) as Hex;
    const clear = await sdks[i].decryption.decryptValues([{ encryptedValue: handle, contractAddress: cWbnb }]);
    const balance = BigInt(clear[handle] as bigint);
    const contributed = BigInt(amounts.contributions[names[i]]);
    const returned = (contributed * leftoverUnits) / plainTotal;
    distributed += returned;
    const expected = BigInt(amounts.wraps[names[i]]) - contributed + returned;
    const ok = balance === expected;
    leftoverLines.push(`${names[i]}: cWBNB balance equals wrapped - contributed + floor(contribution x leftover units / total): ${ok ? "yes" : "NO"}`);
    if (!ok) process.exitCode = 1;
  }
  const dust = leftoverUnits - distributed;
  if (dust < 0n || dust >= BigInt(n)) throw new Error("Return rounding exceeds the per-wallet floor bound");
  leftoverLines.push(`Returned balances plus ${dust} unallocated units and ${leftoverWei % RATE} sub-unit wei reconcile to the unused quote.`);
  writeFileSync(run.file("leftover-checked.txt"), `${leftoverLines.join("\n")}\n`);
  console.log(leftoverLines.join("\n"));
  console.log(`[proven] token ${token} created and bought on the OpenFour fork by the launcher; ${n} wallets claimed shares; the buy returned a positive token amount: ${reservedTokens > 0n ? "yes" : "NO"}`);

  run.markdown();
  [...sdks, creatorSdk].forEach((sdk) => sdk.terminate());
  // WBNB amounts this small are under what check-no-amount-leak.ts can search for, so the check here is decryption.
  console.log(`record written to ${run.dir}. Next: tsx scripts/check-decrypt-denied.ts ${L} ${wallets[0].account!.address} ${shareToken}`);
}

const [dir, wallets = "3", seconds = "180", variant] = process.argv.slice(2);
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key || !dir || (variant !== undefined && !["sealed", "refund", "over"].includes(variant))) {
  console.error("usage: PRIVATE_KEY=0x... tsx scripts/openfour-run.ts <run-dir> [wallets=3] [saleSeconds=180] [sealed|refund|over]");
  process.exit(2);
}
main(dir, Number(wallets), Number(seconds), key, variant as Variant)
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    const short = (err as { shortMessage?: string }).shortMessage;
    console.error(short ?? (err instanceof Error ? err.message.split("\n")[0] : String(err).split("\n")[0]));
    process.exit(1);
  });
