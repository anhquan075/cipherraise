// Live checks, on BSC Testnet (chain 97), of contract paths that had only run in unit or fork tests.
//
//   timed-setup <state.json>  Creates two raises that Alice alone funds, and leaves them waiting:
//                               A: closed, finalized and unwrapped, but never launched  -> abortLaunch after 24 h
//                               B: closed, never finalized                              -> abortStalledClose after 7 days
//                             Run it with no keeper watching the factory, or the keeper will launch A and finalize B.
//   timed-cancel  <state.json>  Creates one raise that Alice alone funds and stops at the unwrap request, so that abortLaunch
//                               has to cancel the unwrap 24 h later. Nobody may send finalizeUnwrap for it.
//   for-keeper    <state.json>  Creates one raise that Alice alone funds and then leaves it alone: a running keeper has to
//                               close, reveal and launch it.
//   abort-launch  <raise>       After A's 24 h delay: abortLaunch, then Alice's refund.
//   abort-stalled <raise>       After B's 7 day timeout: abortStalledClose, then Alice's refund.
//                               Before the delay passes, both send nothing: they check that the refund token's balance
//                               can be decrypted, say when the call opens, and exit 3.
//   quick <launcher>            On an already launched raise: Alice claims her share, a vault dividend is claimed through
//                               a signed claim that a separate relayer submits, and the share is converted back to
//                               the plain token.
//
// PRIVATE_KEY is a funded testnet key (creator, contributor and, on `quick`, the contributor whose raise it is).
// Contribution amounts are random per run and are never printed or written to the state file.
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
  parseEther,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { FLAP_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { claimTypedData } from "../apps/web/src/lib/claim-typed-data.ts";
import { abortStep, readAbortTarget, type AbortCall } from "./abort-target.ts";
import { gasPriceWithFloor, RaiseState } from "../supabase/functions/_shared/keeper-decision.ts";

const deployments = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../contracts/deployments/bsc-testnet.json"), "utf8"),
);
const portal = deployments.flap.portal as Address;
const tokenImpl = deployments.flap.tokenImpl as Address;
const quoteUsd = deployments.flap.quoteUsd as Address;
const v2Router = deployments.flap.v2Router as Address;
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
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function totalRaised() view returns (bytes32)",
  "function unwrapRequestId() view returns (bytes32)",
  "function finalizedAt() view returns (uint64)",
  "function closedAt() view returns (uint64)",
  "function cQuote() view returns (address)",
  "function CLOSE_TIMEOUT() view returns (uint64)",
  "function ABORT_LAUNCH_DELAY() view returns (uint64)",
  "function shareToken() view returns (address)",
  "function taxVault() view returns (address)",
  "function launchedToken() view returns (address)",
  "function claimed(address) view returns (bool)",
  "function refunded(address) view returns (bool)",
  "function close()",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function abortLaunch()",
  "function abortStalledClose()",
  "function claimTo(address recipient)",
  "function refund()",
]);
const VAULT_ABI = parseAbi([
  "function syncRevenue() returns (uint64)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function claimNonces(address) view returns (uint256)",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
]);
const ERC20_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);
const WRAPPER_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "function unwrap(address from, address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function rate() view returns (uint256)",
  "function unwrapCancelled(bytes32 unwrapRequestId) view returns (bool)",
  "event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)",
]);
const ROUTER_ABI = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

const ABORT_LAUNCH_DELAY = 24n * 3600n;
const CLOSE_TIMEOUT = 7n * 24n * 3600n;

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const chain = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
} as const;
const publicClient = createPublicClient({ chain, transport: http(rpc) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Wallet = ReturnType<typeof createWalletClient>;
const walletFor = (pk: Hex) => createWalletClient({ account: privateKeyToAccount(pk), chain, transport: http(rpc) });
const sdkFor = (walletClient: Wallet) =>
  new ZamaSDK(
    createConfig({ chains: [bscTestnet], publicClient, walletClient, relayers: { [bscTestnet.id]: node() } }),
  );

async function send(label: string, wallet: Wallet, params: Record<string, unknown>) {
  const gasPrice = gasPriceWithFloor(await publicClient.getGasPrice());
  const hash = await wallet.writeContract({ ...params, gasPrice } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted (tx=${hash})`);
  console.log(`[tx OK] ${label}: ${hash} (gas=${receipt.gasUsed})`);
  return receipt;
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

/** One decrypted value as a bigint; a missing value is an error, never a silent zero. */
function clearOf(dec: { clearValues: Record<Hex, unknown> }, handle: Hex, label: string): bigint {
  const v = dec.clearValues[handle];
  if (v === undefined || v === null) throw new Error(`relayer returned no clear value for ${label}`);
  return BigInt(v as string | number | bigint | boolean);
}

async function chainNow() {
  return (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
}

async function waitUntil(ts: bigint, label: string) {
  for (;;) {
    const now = await chainNow();
    if (now >= ts) return;
    console.log(`[wait] ${label}: ${ts - now}s left`);
    await sleep(Math.min(Number(ts - now) * 1000, 5000));
  }
}

function mineTaxTokenSalt(): Hex {
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = BigInt(Date.now()) * 1_000_000n;
  for (let i = 0n; ; i++) {
    const salt = keccak256(toHex(seedBase + i));
    if (getContractAddress({ opcode: "CREATE2", from: portal, salt, bytecodeHash }).toLowerCase().endsWith("7777")) {
      return salt;
    }
  }
}

/** A raise that one wallet can fund alone: floor 2,000, wallet limit = hard cap = 3,000, sale of `duration` seconds. */
async function createAndFund(label: string, alice: Wallet, sdk: ZamaSDK, duration: number): Promise<Address> {
  const addr = alice.account!.address;
  const saltLockFee = await publicClient.readContract({ address: portal, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
  const cfg = encodeAbiParameters(
    FLAP_RAISE_CONFIG,
    [
      {
        name: `CipherRaise ${label}`,
        symbol: label.slice(0, 5).toUpperCase(),
        meta: "ipfs://cipherraise-live-path-checks",
        salt: mineTaxTokenSalt(),
        minRaise: 2_000_000_000n,
        hardCap: 3_000_000_000n,
        walletCap: 3_000_000_000n,
        saleDuration: duration,
        quoteAdapter,
        vaultFactory,
        auditor: zeroAddress,
        creatorBps: 0,
        vestingDuration: 0,
        minContributors: 0,
      },
    ],
  );
  const created = await send(`${label}.newLauncher`, alice, {
    address: portal,
    abi: PORTAL_ABI,
    functionName: "newLauncher",
    args: [factory, cfg],
    value: saltLockFee,
    gas: 1_800_000n,
  });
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

  await send(`${label}.mint`, alice, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [addr, parseEther("2500")], gas: 200_000n });
  await send(`${label}.approve`, alice, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [cUsd, parseEther("2500")], gas: 100_000n });
  await send(`${label}.wrap`, alice, { address: cUsd, abi: WRAPPER_ABI, functionName: "wrap", args: [addr, parseEther("2500")], gas: 1_500_000n });

  // Random contribution between 2,050 and 2,400 (6 decimals). Never printed or stored.
  const units = BigInt(randomInt(2_050, 2_401)) * 1_000_000n + BigInt(randomInt(0, 1_000_000));
  const enc = await sdk.encrypt({ values: [{ value: units, type: "euint64" }], contractAddress: cUsd, userAddress: addr });
  await send(`${label}.contribute`, alice, {
    address: cUsd,
    abi: WRAPPER_ABI,
    functionName: "confidentialTransferAndCall",
    args: [launcher, enc.encryptedValues[0], enc.inputProof, "0x"],
    gas: 3_500_000n,
  });
  console.log(`${label}: launcher ${launcher}`);
  return launcher;
}

async function expectRevert(what: string, call: () => Promise<unknown>) {
  try {
    await call();
  } catch {
    console.log(`[guard OK] ${what} reverts as expected`);
    return;
  }
  throw new Error(`GUARD FAILURE: ${what} did not revert`);
}

async function timedSetup(statePath: string, alice: Wallet) {
  const sdk = sdkFor(alice);
  const A = await createAndFund("aborta", alice, sdk, 300);
  const B = await createAndFund("stallb", alice, sdk, 300);
  const deadline = (await Promise.all([A, B].map((l) => publicClient.readContract({ address: l, abi: LAUNCHER_ABI, functionName: "saleDeadline" })))).reduce((m, d) => (d > m ? d : m), 0n);
  await waitUntil(deadline, "sale deadline");

  // B stops at the close. Nothing is ever sent to finalize it.
  await send("stallb.close", alice, { address: B, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n });

  // A goes on to the unwrap and stops before launch.
  await send("aborta.close", alice, { address: A, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n });
  const totalHandle = await publicClient.readContract({ address: A, abi: LAUNCHER_ABI, functionName: "totalRaised" });
  const dec = await decryptPublic(sdk, totalHandle, "aborta total");
  const plainTotal = clearOf(dec, totalHandle, "aborta total");
  await send("aborta.finalize", alice, { address: A, abi: LAUNCHER_ABI, functionName: "finalize", args: [plainTotal, dec.decryptionProof], gas: 2_000_000n });
  const reqId = await publicClient.readContract({ address: A, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
  const dec2 = await decryptPublic(sdk, reqId, "aborta unwrap");
  await send("aborta.finalizeUnwrap", alice, {
    address: cUsd,
    abi: WRAPPER_ABI,
    functionName: "finalizeUnwrap",
    args: [reqId, clearOf(dec2, reqId, "aborta unwrap"), dec2.decryptionProof],
    gas: 1_500_000n,
  });

  const [stateA, stateB, finalizedAt, closedAt] = await Promise.all([
    publicClient.readContract({ address: A, abi: LAUNCHER_ABI, functionName: "state" }),
    publicClient.readContract({ address: B, abi: LAUNCHER_ABI, functionName: "state" }),
    publicClient.readContract({ address: A, abi: LAUNCHER_ABI, functionName: "finalizedAt" }),
    publicClient.readContract({ address: B, abi: LAUNCHER_ABI, functionName: "closedAt" }),
  ]);
  if (stateA !== RaiseState.Unwrapping) throw new Error(`raise A is in state ${stateA}, expected Unwrapping`);
  if (stateB !== RaiseState.Closing) throw new Error(`raise B is in state ${stateB}, expected Closing`);

  // The guards must hold before the delays have passed.
  await expectRevert("abortLaunch before the 24 h delay", () =>
    publicClient.simulateContract({ address: A, abi: LAUNCHER_ABI, functionName: "abortLaunch", account: alice.account }),
  );
  await expectRevert("abortStalledClose before the 7 day timeout", () =>
    publicClient.simulateContract({ address: B, abi: LAUNCHER_ABI, functionName: "abortStalledClose", account: alice.account }),
  );

  writeFileSync(
    statePath,
    JSON.stringify(
      {
        A: { launcher: A, finalizedAt: finalizedAt.toString(), abortableAt: (finalizedAt + ABORT_LAUNCH_DELAY).toString() },
        B: { launcher: B, closedAt: closedAt.toString(), abortableAt: (closedAt + CLOSE_TIMEOUT).toString() },
      },
      null,
      2,
    ),
  );
  console.log(`state written to ${statePath}`);
  console.log(`abortLaunch is possible from chain time ${finalizedAt + ABORT_LAUNCH_DELAY}; abortStalledClose from ${closedAt + CLOSE_TIMEOUT}`);
  sdk.terminate();
}

async function forKeeper(statePath: string, alice: Wallet) {
  const sdk = sdkFor(alice);
  try {
    const raise = await createAndFund("keepr", alice, sdk, 300);
    const deadline = await publicClient.readContract({ address: raise, abi: LAUNCHER_ABI, functionName: "saleDeadline" });
    writeFileSync(statePath, JSON.stringify({ raise, saleDeadline: deadline.toString() }, null, 2));
    console.log(`left to the keeper; the sale closes at ${new Date(Number(deadline) * 1000).toISOString()}`);
  } finally {
    sdk.terminate();
  }
}

async function timedCancel(statePath: string, alice: Wallet) {
  const sdk = sdkFor(alice);
  try {
    const raise = await createAndFund("cancl", alice, sdk, 300);
    const read = <T>(functionName: string) =>
      publicClient.readContract({ address: raise, abi: LAUNCHER_ABI, functionName } as never) as Promise<T>;
    await waitUntil(await read<bigint>("saleDeadline"), "sale deadline");
    await send("cancl.close", alice, { address: raise, abi: LAUNCHER_ABI, functionName: "close", gas: 1_500_000n });
    const totalHandle = await read<Hex>("totalRaised");
    const dec = await decryptPublic(sdk, totalHandle, "cancl total");
    await send("cancl.finalize", alice, {
      address: raise,
      abi: LAUNCHER_ABI,
      functionName: "finalize",
      args: [clearOf(dec, totalHandle, "cancl total"), dec.decryptionProof],
      gas: 2_000_000n,
    });
    const [state, finalizedAt, delay] = [await read<number>("state"), await read<bigint>("finalizedAt"), await read<bigint>("ABORT_LAUNCH_DELAY")];
    if (state !== RaiseState.Unwrapping) throw new Error(`raise is in state ${state}, expected Unwrapping`);
    await expectRevert("abortLaunch before the 24 h delay", () =>
      publicClient.simulateContract({ address: raise, abi: LAUNCHER_ABI, functionName: "abortLaunch", account: alice.account }),
    );
    writeFileSync(statePath, JSON.stringify({ raise, finalizedAt: finalizedAt.toString(), abortableAt: (finalizedAt + delay).toString() }, null, 2));
    console.log(`stopped at the unwrap request; abortLaunch opens at ${new Date(Number(finalizedAt + delay) * 1000).toISOString()}`);
  } finally {
    sdk.terminate();
  }
}

/** Did this raise's unwrap end in a cancel? The first wrapper version cannot cancel and has no such read. */
async function unwrapWasCancelled(raise: Address, quote: Address): Promise<boolean> {
  const id = await publicClient.readContract({ address: raise, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" });
  return publicClient
    .readContract({ address: quote, abi: WRAPPER_ABI, functionName: "unwrapCancelled", args: [id] })
    .catch(() => false);
}

async function abortAndRefund(raise: Address, alice: Wallet, call: AbortCall) {
  const read = (address: Address, functionName: string, args: unknown[] = []) =>
    publicClient.readContract({ address, abi: LAUNCHER_ABI, functionName, args } as never) as Promise<unknown>;
  const addr = alice.account!.address;
  const target = await readAbortTarget(read, raise, call);
  const step = abortStep(call, target, await chainNow(), (await read(raise, "refunded", [addr])) as boolean);

  const sdk = sdkFor(alice);
  try {
    // The balance in the raise's own wrapped token. Never printed.
    const balance = async () => {
      const handle = (await publicClient.readContract({
        address: target.quote,
        abi: WRAPPER_ABI,
        functionName: "confidentialBalanceOf",
        args: [addr],
      })) as Hex;
      const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: target.quote }]);
      if (values[handle] === undefined) throw new Error("the refund token's balance did not decrypt");
      return BigInt(values[handle] as bigint);
    };
    const before = await balance();
    if (step === "wait") {
      console.log(`[ready] balance in the refund token ${target.quote} decrypts`);
      console.log(`NOT YET: ${call} opens at ${new Date(Number(target.opens) * 1000).toISOString()} (chain time ${target.opens})`);
      process.exitCode = 3;
      return;
    }
    if (step === "abort") {
      await send(call, alice, { address: raise, abi: LAUNCHER_ABI, functionName: call, gas: 1_500_000n });
      const state = await read(raise, "state");
      if (state !== RaiseState.Refunding) throw new Error(`state after ${call} is ${state}, expected Refunding`);
      if (call === "abortLaunch") {
        const cancelled = await unwrapWasCancelled(raise, target.quote);
        console.log(cancelled ? "[proven] the pending unwrap was cancelled" : "the unwrap had arrived, so the quote was wrapped again");
      }
    } else {
      console.log(`${raise} is already in Refunding; going on with the refund`);
    }

    await send("refund", alice, { address: raise, abi: LAUNCHER_ABI, functionName: "refund", gas: 3_000_000n });
    if (!(await read(raise, "refunded", [addr]))) throw new Error("refund() succeeded but refunded(alice) is false");
    if ((await balance()) <= before) throw new Error("refund() completed but the decrypted balance did not increase");
    console.log(`[proven] ${raise} is in Refunding after ${call}; refund flag set and decrypted balance increased`);
  } finally {
    sdk.terminate();
  }
}

async function quick(launcher: Address, pk: Hex) {
  const alice = walletFor(pk);
  const addr = alice.account!.address;
  const sdk = sdkFor(alice);
  const [shareToken, taxVault, token] = await Promise.all([
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "shareToken" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "taxVault" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
  ]);
  if ((await publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "state" })) !== RaiseState.Launched) {
    throw new Error("raise is not launched");
  }

  // 1. Alice claims her share to her own address.
  if (!(await publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "claimed", args: [addr] }))) {
    await send("claimTo", alice, { address: launcher, abi: LAUNCHER_ABI, functionName: "claimTo", args: [addr], gas: 3_000_000n });
  }

  // 2. Trade on the real pool so the tax vault receives revenue.
  await send("swap.mint", alice, { address: quoteUsd, abi: ERC20_ABI, functionName: "mint", args: [addr, parseEther("600")], gas: 200_000n });
  await send("swap.approve", alice, { address: quoteUsd, abi: ERC20_ABI, functionName: "approve", args: [v2Router, parseEther("600")], gas: 100_000n });
  const swapDeadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
  await send("swap.buy", alice, {
    address: v2Router,
    abi: ROUTER_ABI,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [parseEther("500"), 0n, [quoteUsd, token], addr, swapDeadline],
    gas: 2_000_000n,
  });
  const bought = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
  await send("swap.approveToken", alice, { address: token, abi: ERC20_ABI, functionName: "approve", args: [v2Router, bought], gas: 100_000n });
  await send("swap.sell", alice, {
    address: v2Router,
    abi: ROUTER_ABI,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [(bought * 8n) / 10n, 0n, [token, quoteUsd], addr, swapDeadline],
    gas: 3_000_000n,
  });
  await send("vault.syncRevenue", alice, { address: taxVault, abi: VAULT_ABI, functionName: "syncRevenue", gas: 3_000_000n });

  // 3. The vault's signed claim: Alice signs, naming a separate relayer, which pays the gas.
  const relayerKey = generatePrivateKey();
  const relayer = walletFor(relayerKey);
  const fundHash = await alice.sendTransaction({
    to: relayer.account!.address,
    value: parseEther("0.004"),
    gasPrice: gasPriceWithFloor(await publicClient.getGasPrice()),
  } as never);
  const fundReceipt = await publicClient.waitForTransactionReceipt({ hash: fundHash });
  if (fundReceipt.status !== "success") throw new Error("funding the relayer reverted");
  const nonce = await publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "claimNonces", args: [addr] });
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const signature = await alice.signTypedData({
    account: alice.account!,
    ...claimTypedData({
      kind: "vault",
      chainId: 97,
      verifyingContract: taxVault,
      contributor: addr,
      recipient: addr,
      relayer: relayer.account!.address,
      nonce,
      deadline,
    }),
  } as never);
  await expectRevert("a vault claim submitted by a wallet other than the named relayer", () =>
    publicClient.simulateContract({
      address: taxVault,
      abi: VAULT_ABI,
      functionName: "claimToWithSig",
      args: [addr, addr, relayer.account!.address, deadline, signature],
      account: addr,
    }),
  );
  await send("vault.claimToWithSig (relayed)", relayer, {
    address: taxVault,
    abi: VAULT_ABI,
    functionName: "claimToWithSig",
    args: [addr, addr, relayer.account!.address, deadline, signature],
    gas: 4_000_000n,
  });
  const nonceAfter = await publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "claimNonces", args: [addr] });
  if (nonceAfter !== nonce + 1n) throw new Error("claim nonce did not advance");
  console.log("[proven] the vault's relayed claim ran: a separate relayer submitted Alice's signed claim");

  // 4. Convert the share back to the plain token. This publishes the size of the converted amount; the amount is
  // not printed here.
  const shareHandle = await publicClient.readContract({ address: shareToken, abi: WRAPPER_ABI, functionName: "confidentialBalanceOf", args: [addr] });
  const values = await sdk.decryption.decryptValues([{ encryptedValue: shareHandle, contractAddress: shareToken }]);
  const units = BigInt(values[shareHandle] ?? 0n);
  if (units === 0n) throw new Error("Alice has no share to convert");
  const rate = await publicClient.readContract({ address: shareToken, abi: WRAPPER_ABI, functionName: "rate" });
  const before = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
  const enc = await sdk.encrypt({ values: [{ value: units, type: "euint64" }], contractAddress: shareToken, userAddress: addr });
  const unwrapReceipt = await send("share.unwrap", alice, {
    address: shareToken,
    abi: WRAPPER_ABI,
    functionName: "unwrap",
    args: [addr, addr, enc.encryptedValues[0], enc.inputProof],
    gas: 3_500_000n,
  });
  let reqId: Hex | undefined;
  for (const log of unwrapReceipt.logs) {
    if (log.address.toLowerCase() !== shareToken.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: WRAPPER_ABI, data: log.data, topics: log.topics });
      if (d.eventName === "UnwrapRequested") reqId = d.args.unwrapRequestId;
    } catch {
      /* other event */
    }
  }
  if (!reqId) throw new Error("UnwrapRequested not found");
  const dec = await decryptPublic(sdk, reqId, "share unwrap");
  const plain = clearOf(dec, reqId, "share unwrap");
  await send("share.finalizeUnwrap", alice, {
    address: shareToken,
    abi: WRAPPER_ABI,
    functionName: "finalizeUnwrap",
    args: [reqId, plain, dec.decryptionProof],
    gas: 1_500_000n,
  });
  const after = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
  if (after - before !== plain * rate || plain !== units) throw new Error("plain token balance does not match the converted share");
  console.log("[proven] the share was converted back to the plain token, and the plain balance matches the share");
  sdk.terminate();
}

const [mode, arg] = process.argv.slice(2);
const pk = process.env.PRIVATE_KEY as Hex | undefined;
if (!pk || !arg || !["timed-setup", "timed-cancel", "for-keeper", "abort-launch", "abort-stalled", "quick"].includes(mode ?? "")) {
  console.error("usage: PRIVATE_KEY=0x... tsx scripts/live-path-checks.ts <timed-setup|timed-cancel|for-keeper> <state.json>");
  console.error("       PRIVATE_KEY=0x... tsx scripts/live-path-checks.ts <abort-launch|abort-stalled> <raise address>");
  console.error("       PRIVATE_KEY=0x... tsx scripts/live-path-checks.ts quick <launcher address>");
  process.exit(2);
}
const key = pk as Hex;
const alice = walletFor(key);
const runs: Record<string, () => Promise<void>> = {
  "timed-setup": () => timedSetup(arg, alice),
  "timed-cancel": () => timedCancel(arg, alice),
  "for-keeper": () => forKeeper(arg, alice),
  "abort-launch": () => abortAndRefund(arg as Address, alice, "abortLaunch"),
  "abort-stalled": () => abortAndRefund(arg as Address, alice, "abortStalledClose"),
  quick: () => quick(arg as Address, key),
};
runs[mode!]!()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
