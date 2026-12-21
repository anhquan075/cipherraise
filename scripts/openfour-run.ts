// A recorded three-wallet run of the OpenFour launcher variant on BSC Testnet (chain 97): contribute with encrypted
// amounts, close, reveal, unwrap, then `launch(createArgs, signature)` creates a token on OUR fork of OpenFour's Core
// and buys with the whole total, and every wallet claims an encrypted share.
//
//   PRIVATE_KEY=0x... tsx scripts/openfour-run.ts <run-dir> [wallets=3] [saleSeconds=180]
//
// PRIVATE_KEY is the CipherRaise deployer. It creates the raise, pays the test wallets' gas, and is `Core.signer` on our
// fork, so it signs the `createToken` arguments. A different wallet (wallet1) sends `launch`, to show anyone can.
// Files in <run-dir> follow scripts/evidence-run.ts: addresses.json and transactions.json are safe to commit;
// accounts.private.json and amounts.private.json are git-ignored (*.private.json). Amounts are never printed, and the
// checks below print yes or no only. The run resumes where it stopped when started again with the same folder.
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
  decodeAbiParameters,
  decodeEventLog,
  encodeAbiParameters,
  encodePacked,
  http,
  keccak256,
  parseAbi,
  parseAbiParameters,
  parseEther,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { evidenceWallets } from "./evidence-wallets.ts";
import { verifyFactoryLauncher } from "./openfour-sign-launch.ts";
import { gasPriceWithFloor, LAUNCH_GAS_LIMIT } from "./keeper-decision.ts";

const here = dirname(fileURLToPath(import.meta.url));
const deployments = JSON.parse(readFileSync(resolve(here, "../contracts/deployments/bsc-testnet.json"), "utf8"));
const wbnb = deployments.flap.wbnb as Address;
const cWbnb = deployments.cipherraise.confidentialWbnbToken as Address;
const of = deployments.openfour as { core: Address; launcherFactory: Address; wbnbQuoteAdapter: Address; shareTokenDeployer: Address };
if (!of?.launcherFactory) throw new Error("contracts/deployments/bsc-testnet.json has no `openfour` section yet: deploy first");

const FACTORY_ABI = parseAbi([
  "function create((string name, string symbol, string meta, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address auditor, uint16 creatorBps, uint32 vestingDuration, uint256 presetId, uint256 maxSupply, uint256 saleAmount, bytes32 paramsHash) c) returns (address launcher)",
  "event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter)",
]);
const CORE_ABI = parseAbi(["function signer() view returns (address)"]);
const LAUNCHER_ABI = parseAbi([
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
const State = { Open: 0, Closing: 1, Refunding: 2, Unwrapping: 3, Launched: 4 } as const;
// Confidential units have 6 decimals; WBNB has 18. The raise is small on purpose: the deployer holds little tBNB.
const WALLET_CAP = 2_000n; // 0.002 WBNB, the wallet limit and the hard cap
const MIN_RAISE = 1_000n; // 0.001 WBNB
const RATE = 1_000_000_000_000n;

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

// ---- the run -----------------------------------------------------------------------------------------------------

async function main(dir: string, n: number, saleSeconds: number, pk: Hex) {
  if (!Number.isSafeInteger(n) || n < 2 || n > 20) throw new Error("use 2 to 20 wallets");
  if (!Number.isSafeInteger(saleSeconds) || saleSeconds < 60 || saleSeconds > 2592000) throw new Error("invalid sale duration");
  if (await publicClient.getChainId() !== chain.id) throw new Error("expected BSC testnet (97)");
  const run = new Run(resolve(dir));
  const creator = walletFor(pk);
  const creatorAddr = creator.account!.address;

  const meta = { venue: "openfour-fork", factory: of.launcherFactory, wallets: n, saleSeconds };
  const savedMeta = run.readJson<typeof meta | undefined>("run.json", undefined);
  if (savedMeta && JSON.stringify(savedMeta) !== JSON.stringify(meta)) {
    throw new Error(`${dir} was started as ${JSON.stringify(savedMeta)}, not ${JSON.stringify(meta)}; use a new folder`);
  }
  run.writeJson("run.json", meta);

  // The signer of createToken must be our deployer, or launch can never succeed. Check before spending anything.
  const coreSigner = await publicClient.readContract({ address: of.core, abi: CORE_ABI, functionName: "signer" });
  if (coreSigner.toLowerCase() !== creatorAddr.toLowerCase()) throw new Error("the fork Core's signer is not the deployer key");

  const wallets = evidenceWallets(run.dir, pk, n, run.steps.length > 0).map(walletFor);
  const names = wallets.map((_, i) => `wallet${i + 1}`);

  // Every wallet wraps the same amount (the wallet limit), so a public wrap says nothing about a contribution.
  type Amounts = { contributions: Record<string, string>; wraps: Record<string, string> };
  let amounts = run.readJson<Amounts>("amounts.private.json", { contributions: {}, wraps: {} });
  if (Object.keys(amounts.contributions).length !== n) {
    if (run.steps.length) throw new Error("Restore the original amounts before resuming");
    const picks = new Set<bigint>();
    // The total must land between the minimum and the cap, whatever n is: n distinct values in [lo, hi] sum to [n*lo, n*hi].
    const lo = Math.ceil((Number(MIN_RAISE) * 1.1) / n);
    const hi = Math.floor((Number(WALLET_CAP) * 0.95) / n);
    if (hi - lo + 1 < n) throw new Error(`${n} wallets do not fit between the minimum and the cap`);
    while (picks.size < n) picks.add(BigInt(randomInt(lo, hi + 1)));
    amounts = { contributions: {}, wraps: {} };
    names.forEach((name, i) => {
      amounts.contributions[name] = [...picks][i].toString();
      amounts.wraps[name] = WALLET_CAP.toString();
    });
    run.writeJson("amounts.private.json", amounts);
  }

  // The token the raise commits to: the template is the exact call data of the hand-made bondingV1 token.
  const template = decodeAbiParameters(
    CREATE_ARGS_TYPE,
    readFileSync(resolve(here, "fixtures/openfour-bondingV1-create-args.hex"), "utf8").trim() as Hex,
  )[0];
  const ip = template.initParams;
  const paramsHash = keccak256(
    encodeAbiParameters(parseAbiParameters("bytes, bytes, bytes, bytes, bytes, bytes"), [
      ip.tokenParams, ip.vaultParams, ip.curveParams, ip.tradeParams, ip.migrateParams, ip.customDataParams,
    ]),
  );

  // 1. Create the raise from the OpenFour factory.
  let addrs = run.readJson<Record<string, unknown>>("addresses.json", {});
  let launcher = addrs.launcher as Address | undefined;
  if (!launcher) {
    const created = await run.tx("create", "creator", call(creator, {
      address: of.launcherFactory,
      abi: FACTORY_ABI,
      functionName: "create",
      args: [{
        name: "CipherRaise OpenFour",
        symbol: "CROF",
        meta: ip.tokenUri,
        minRaise: MIN_RAISE,
        hardCap: WALLET_CAP,
        walletCap: WALLET_CAP,
        saleDuration: saleSeconds,
        quoteAdapter: of.wbnbQuoteAdapter,
        auditor: zeroAddress,
        creatorBps: 0,
        vestingDuration: 0,
        presetId: template.presetId,
        maxSupply: ip.maxSupply,
        saleAmount: ip.saleAmount,
        paramsHash,
      }],
      gas: 3_000_000n,
    }));
    for (const log of created.logs) {
      if (log.address.toLowerCase() !== of.launcherFactory.toLowerCase()) continue;
      try {
        const d = decodeEventLog({ abi: FACTORY_ABI, data: log.data, topics: log.topics });
        if (d.eventName === "OpenFourLauncherCreated") launcher = d.args.launcher;
      } catch {
        /* another event */
      }
    }
    if (!launcher) throw new Error("OpenFourLauncherCreated event not found");
    addrs = { factory: of.launcherFactory, core: of.core, launcher, wallets: wallets.map((w) => w.account!.address) };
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
  const expectedTotal = Object.values(amounts.contributions).reduce((acc, v) => acc + BigInt(v), 0n);
  if (plainTotal !== expectedTotal) throw new Error("the revealed total does not equal the sum of the contributions");
  if (plainTotal < MIN_RAISE) throw new Error("the total is under the minimum: the raise would refund");
  await run.tx("finalize", "creator", call(creator, { address: L, abi: LAUNCHER_ABI, functionName: "finalize", args: [plainTotal, dec.decryptionProof], gas: 2_000_000n }));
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
  const quoteWei = plainTotal * RATE;
  const args = {
    ...template,
    requestId: BigInt(`0x${keccak256(encodePacked(["address", "uint256"], [L, BigInt(Date.now())])).slice(2, 18)}`),
    validTimestamp: BigInt(Math.floor(Date.now() / 1000) + 3600),
    initParams: { ...ip, name: "CipherRaise OpenFour", symbol: "CROF", raiseAmount: (quoteWei * 9890n) / 10000n, quoteAsset: wbnb },
  };
  const createArgs = encodeAbiParameters(CREATE_ARGS_TYPE, [args]);
  const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", 97n, L, keccak256(createArgs)]));
  const signature = await creator.signMessage({ account: creator.account!, message: { raw: digest } });
  await run.tx("launch", names[0], call(wallets[0], { address: L, abi: LAUNCHER_ABI, functionName: "launch", args: [createArgs, signature], gas: LAUNCH_GAS_LIMIT }));

  const [token, shareToken, reservedUnits, reservedTokens] = await Promise.all([
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "shareToken" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
    publicClient.readContract({ address: L, abi: LAUNCHER_ABI, functionName: "reservedTokens" }),
  ]);
  addrs = { ...addrs, token, shareToken };
  run.writeJson("addresses.json", addrs);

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
  if (leftoverUnits === 0n || leftoverUnits !== leftoverWei / RATE || leftoverWei >= quoteWei || !reservedTokens) {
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
  console.log(`record written to ${run.dir}. Next: tsx scripts/check-no-amount-leak.ts ${run.dir}`);
}

const [dir, wallets = "3", seconds = "180"] = process.argv.slice(2);
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!key || !dir) {
  console.error("usage: PRIVATE_KEY=0x... tsx scripts/openfour-run.ts <run-dir> [wallets=3] [saleSeconds=180]");
  process.exit(2);
}
main(dir, Number(wallets), Number(seconds), key)
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    const short = (err as { shortMessage?: string }).shortMessage;
    console.error(short ?? (err instanceof Error ? err.message.split("\n")[0] : String(err).split("\n")[0]));
    process.exit(1);
  });
