// A recorded run on BSC Testnet (chain 97) with N funded wallets, for the evidence folder.
//
//   PRIVATE_KEY=0x... tsx scripts/evidence-run.ts <launch|refund|abort|crowd|crowd-miss|large-crowd> <run-dir> [wallets=3] [saleSeconds=300]
//
//   launch : N wallets contribute different amounts (total between the minimum and the hard cap), then close, finalize,
//            finalizeUnwrap, launch, and each wallet claims its share to its own address.
//   refund : N wallets contribute a total under the minimum, then close, finalize (the raise moves to Refunding) and each
//            wallet takes its refund.
//   abort  : target a below-floor launch, confirm a revert by simulation, then rerun after the 24 h delay for refunds.
//            This creates a NEW raise. Set BSC_TESTNET_RPC_URL to an archive node for resume and the leak scan.
//            For the existing timed raises use live-path-checks.ts instead.
//   crowd  : like launch, with a minimum crowd of 3. The wallet count is decrypted and confirmed before the total is opened.
//   crowd-miss : 3 or 4 wallets against a minimum crowd of 5. Enough money, too few wallets: the raise refunds, and the
//            script checks that the total was never opened and that Zama refuses to decrypt it (total-sealed.txt).
//   large-crowd : like crowd, with 30 or more wallets against a minimum crowd of 30, a few at a time. The raise is named
//            "CipherRaise N test wallets", so nobody takes the wallets for N people. Allow 900 seconds for 50 wallets.
//
// Every transaction hash is written to <run-dir>/transactions.json the moment it is sent, and the run resumes where it
// stopped when started again with the same <run-dir>: a step already recorded as done is skipped, one recorded as sent
// is looked up on chain. Files in <run-dir>:
//   addresses.json         launcher, share token, vault, token, and the test wallets' addresses. Safe to commit.
//   transactions.json      step, wallet label, hash, status. Safe to commit.
//   transactions.md        the same as a table with explorer links.
//   accounts.private.json  run salt and addresses. Resume with the same deployer. Never commit.
//   amounts.private.json   the plain contribution, wrap and (after the claims) share amounts of each wallet. git-ignored: read by check-no-amount-leak.ts
// Amounts are never printed or written to a committed file (the wraps are public on chain but are kept out too). Every wallet wraps the same amount, the wallet limit, so a public wrap says nothing about
// the contribution. Do not run a keeper on the factory during a recorded run: two senders for one step make
// one of them revert.
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  parseEther,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { evidenceWallets } from "./evidence-wallets.ts";
import { gasPriceWithFloor, LAUNCH_GAS_LIMIT, RaiseState as State } from "./keeper-decision.ts";
import { classifyDecrypt } from "./amount-leak.ts";
import { abortBudget, prepareAbort } from "./evidence-abort.ts";
import { forEachLimit, raiseTerms, type Mode } from "./evidence-terms.ts";
import { FLAP_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { MAX_SALE_SECONDS, MIN_SALE_SECONDS } from "../apps/web/src/lib/raise-form-validation.ts";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const portal = deployments.flap.portal as Address;
const tokenImpl = deployments.flap.tokenImpl as Address;
const quoteUsd = deployments.flap.quoteUsd as Address;
const cUsd = deployments.cipherraise.confidentialQuoteToken as Address;
const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter as Address;
const vaultFactory = deployments.cipherraise.crowdTaxVaultFactory as Address;
const factory = deployments.cipherraise.launcherFactory as Address;
const acl = deployments.zama.acl as Address;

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
  "function crowdFailed() view returns (bool)",
  "function confirmCrowd(uint64 plainCount, bytes decryptionProof)",
]);
const ACL_ABI = parseAbi(["function isAllowedForDecryption(bytes32 handle) view returns (bool)"]);
const ERC20_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);
const WRAPPER_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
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

/** Whether anyone may ask Zama for the raise total. `close` or `confirmCrowd` opens it; nothing can close it again. */
async function totalIsPublic(launcher: Address) {
  const handle = await publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "totalRaised" });
  return publicClient.readContract({ address: acl, abi: ACL_ABI, functionName: "isAllowedForDecryption", args: [handle] });
}

/** After a missed crowd: the contract gave the crowd as the reason, and neither the chain nor Zama gives out the total. */
async function checkTotalSealed(run: Run, launcher: Address, sdk: ZamaSDK) {
  const read = { address: launcher, abi: LAUNCHER_ABI } as const;
  const [crowdFailed, revealed, handle, open] = await Promise.all([
    publicClient.readContract({ ...read, functionName: "crowdFailed" }),
    publicClient.readContract({ ...read, functionName: "revealedTotal" }),
    publicClient.readContract({ ...read, functionName: "totalRaised" }),
    totalIsPublic(launcher),
  ]);
  const outcome = classifyDecrypt(await sdk.decryption.decryptPublicValues([handle])
    .then(() => ({ ok: true as const }), (error) => ({ ok: false as const, error })));
  const lines = [
    `the contract refunded because of the crowd: ${crowdFailed ? "yes" : "NO"}`,
    `the contract stores no revealed total: ${revealed === 0n ? "yes" : "NO"}`,
    `Zama's access list keeps the total closed to the public: ${open ? "NO" : "yes"}`,
    `public decryption of the total: ${outcome}`,
  ];
  writeFileSync(run.file("total-sealed.txt"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  if (!crowdFailed || revealed !== 0n || open || outcome !== "refused") process.exitCode = 1;
}

/** A contract write, as the function `Run.tx` calls with the gas price it chose. */
const call = (wallet: Wallet, params: Record<string, unknown>) => (gasPrice: bigint) =>
  wallet.writeContract({ ...params, gasPrice } as never);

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
  const gasMoney = parseEther(mode === "large-crowd" ? "0.0012" : "0.006");
  const names = wallets.map((_, i) => `wallet${i + 1}`);

  type Amounts = { contributions: Record<string, string>; wraps: Record<string, string>; shares?: Record<string, string>; totals?: Record<string, string> };
  let amounts = run.readJson<Amounts>("amounts.private.json", { contributions: {}, wraps: {} });
  if (Object.keys(amounts.contributions).length !== n) {
    if (run.steps.length) throw new Error("cannot replace amounts after starting a run");
    const picks = randomAmounts(n, low, high);
    amounts = { contributions: {}, wraps: {} };
    names.forEach((name, i) => {
      amounts.contributions[name] = picks[i].toString();
      // Every wallet wraps the same amount, the wallet limit. A wrap is public, so a wrap tied to the contribution would
      // narrow it down. The limit is above every contribution, so a wrap never equals one.
      amounts.wraps[name] = walletCap.toString();
    });
    // A missed crowd keeps the total sealed, so the leak check looks for the total too.
    if (mode === "crowd-miss") amounts.totals = { raise: picks.reduce((sum, v) => sum + v, 0n).toString() };
    run.writeJson("amounts.private.json", amounts);
  }

  // 1. Create the raise.
  let addrs = run.readJson<Record<string, unknown>>("addresses.json", {});
  let launcher = addrs.launcher as Address | undefined;
  if (!launcher) {
    const saltLockFee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
    if (saltLockFee > parseEther("0.005")) throw new Error("Salt fee exceeds the testnet evidence budget");
    const cfg = encodeAbiParameters(
      FLAP_RAISE_CONFIG,
      [
        {
          name: mode === "large-crowd" ? `CipherRaise ${n} test wallets` : `CipherRaise ${mode}`,
          symbol: { launch: "EVLCH", refund: "EVRFD", abort: "EVABT", crowd: "EVCRD", "crowd-miss": "EVMIS", "large-crowd": "EVBIG" }[mode],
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
        },
      ],
    );
    const created = await run.tx("create", "creator", call(creator, {
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [factory, cfg],
      value: saltLockFee,
      gas: 1_800_000n,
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
    await run.tx(`${name}.contribute`, name, async (gasPrice) => {
      if (await pastDeadline()) throw new Error(`the sale deadline passed before ${name} contributed: start a new folder`);
      const enc = await withSdk(i, (sdk) => sdk.encrypt({ values: [{ value: BigInt(amounts.contributions[name]), type: "euint64" }], contractAddress: cUsd, userAddress: addr }));
      return call(w, {
        address: cUsd,
        abi: WRAPPER_ABI,
        functionName: "confidentialTransferAndCall",
        args: [L, enc.encryptedValues[0], enc.inputProof, "0x"],
        gas: 3_500_000n,
      })(gasPrice);
    });
  });

  // 3. Close, finalize with the public total, and then either unwrap and launch or refund.
  await waitUntil(await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "saleDeadline" }), "sale deadline");
  await run.tx("close", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n }));
  if (minContributors > 0) {
    await run.tx("confirmCrowd", "creator", async (gasPrice) => {
      // Only the number of wallets is public at this point, not the total.
      if (await totalIsPublic(L)) throw new Error("the total was opened before the crowd was confirmed");
      const countHandle = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "nonzeroCount" });
      const dec = await decryptPublic(creatorSdk, countHandle, "wallet count");
      const count = clearOf(dec, countHandle, "wallet count");
      if (count !== BigInt(n)) throw new Error(`the contract counted ${count} wallets, expected ${n}`);
      return call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "confirmCrowd", args: [count, dec.decryptionProof], gas: 1_500_000n })(gasPrice);
    });
  }
  if (mode !== "crowd-miss") await run.tx("finalize", "creator", async (gasPrice) => {
    const totalHandle = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "totalRaised" });
    const dec = await decryptPublic(creatorSdk, totalHandle, "total");
    const plainTotal = clearOf(dec, totalHandle, "total");
    const expectedTotal = Object.values(amounts.contributions).reduce((acc, v) => acc + BigInt(v), 0n);
    if (plainTotal !== expectedTotal) throw new Error("the revealed total does not equal the sum of the contributions");
    return call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "finalize", args: [plainTotal, dec.decryptionProof], gas: 2_000_000n })(gasPrice);
  });

  const writeAddresses = (extra: Record<string, unknown>) => {
    addrs = { ...addrs, ...extra };
    run.writeJson("addresses.json", addrs);
  };

  if (mode !== "refund" && mode !== "crowd-miss") {
    const state = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "state" });
    const expected = mode === "abort" ? State.Refunding : State.Launched;
    if (state !== State.Unwrapping && state !== expected) throw new Error(`unexpected state ${state} for ${mode}`);
    await run.tx("finalizeUnwrap", "creator", async (gasPrice) => {
      const reqId = await publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
      const dec2 = await decryptPublic(creatorSdk, reqId, "unwrap");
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

  if (mode !== "launch" && mode !== "crowd" && mode !== "large-crowd") {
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
    if (mode === "crowd-miss") await checkTotalSealed(run, L, creatorSdk);
    if (process.exitCode) throw new Error("a refund check failed; see the .txt files in the run folder");
    console.log("[proven] the raise ended in Refunding and every wallet's balance was restored");
  } else {
    await run.tx("launch", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "launch", gas: LAUNCH_GAS_LIMIT }));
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
      shares[names[i]] = BigInt(clear[handle] as bigint).toString();
    });
    amounts.shares = shares;
    run.writeJson("amounts.private.json", amounts);
    console.log(`[proven] launched ${token}; ${n} wallets claimed their shares`);
  }

  run.markdown();
  creatorSdk.terminate();
  console.log(`record written to ${run.dir}. Next: tsx scripts/check-no-amount-leak.ts ${run.dir}`);
}

const MODES: Mode[] = ["launch", "refund", "abort", "crowd", "crowd-miss", "large-crowd"];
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
