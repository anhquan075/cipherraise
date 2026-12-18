import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet, node } from "@zama-fhe/sdk/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  formatEther,
  getContractAddress,
  http,
  keccak256,
  parseAbi,
  parseAbiParameters,
  parseEther,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { claimTypedData } from "../apps/web/src/lib/claim-typed-data.ts";

interface DeploymentsJson {
  chainId: number;
  network: string;
  flap: {
    portal: Address;
    guardian: Address;
    tokenImpl: Address;
    quoteUsd: Address;
    v2Router: Address;
  };
  cipherraise: {
    version: string;
    confidentialQuoteToken: Address;
    erc20QuoteAdapter: Address;
    crowdTaxVaultFactory: Address;
    launcherFactory: Address;
  };
}

const PORTAL_ABI = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address launcher)",
]);

const FACTORY_ABI = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)",
]);

const LAUNCHER_ABI = parseAbi([
  "function version() view returns (string)",
  "function description() view returns (string)",
  "function saleDeadline() view returns (uint64)",
  "function contributorCount() view returns (uint64)",
  "function totalRaised() view returns (bytes32)",
  "function contributions(address) view returns (bytes32)",
  "function state() view returns (uint8)",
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
  "function claimNonces(address) view returns (uint256)",
  "function claimed(address) view returns (bool)",
  "function refunded(address) view returns (bool)",
  "function close()",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
  "function launch()",
  "function claimTo(address recipient)",
  "function claimToWithSig(address contributor, address recipient, address relayer, uint256 deadline, bytes signature)",
  "function refund()",
]);

const VESTING_WALLET_ABI = parseAbi([
  "function owner() view returns (address)",
  "function start() view returns (uint256)",
  "function duration() view returns (uint256)",
  "function released(address token) view returns (uint256)",
  "function releasable(address token) view returns (uint256)",
  "function release(address token)",
]);

const VAULT_ABI = parseAbi([
  "function version() view returns (string)",
  "function totalRevenueSynced() view returns (uint256)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function syncRevenue() returns (uint64)",
  "function claimTo(address recipient)",
]);

const USD_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);

const CQUOTE_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
]);

const ROUTER_ABI = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function mineTaxTokenSalt(portal: Address, tokenImpl: Address): { salt: Hex; predictedToken: Address; attempts: number } {
  const implHex = tokenImpl.slice(2).toLowerCase();
  const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implHex}5af43d82803e903d91602b57fd5bf3` as Hex;
  const bytecodeHash = keccak256(initCode);
  const seedBase = BigInt(Date.now()) * 1_000_000n;

  for (let i = 0n; ; i++) {
    const candidate = keccak256(toHex(seedBase + i));
    const predicted = getContractAddress({
      opcode: "CREATE2",
      from: portal,
      salt: candidate,
      bytecodeHash,
    });
    if (predicted.toLowerCase().endsWith("7777")) {
      return { salt: candidate, predictedToken: predicted, attempts: Number(i + 1n) };
    }
  }
}

async function decryptWithRetry(sdk: ZamaSDK, handle: Hex, label: string) {
  const start = performance.now();
  for (let attempt = 1; attempt <= 16; attempt++) {
    try {
      const res = await sdk.decryption.decryptPublicValues([handle]);
      return {
        res,
        ms: Math.round(performance.now() - start),
        attempts: attempt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`[relayer] ${label} attempt ${attempt}/16 failed (${msg}); retrying in 5s...`);
      if (attempt === 16) throw err;
      await sleep(5000);
    }
  }
  throw new Error(`Relayer decryption failed for ${label}`);
}

async function assertPrivateHandleDenied(sdk: ZamaSDK, handle: Hex, label: string) {
  if (handle === zeroHash) {
    throw new Error(`Expected non-zero ciphertext handle for ${label}`);
  }
  try {
    await sdk.decryption.decryptPublicValues([handle]);
    throw new Error(`SECURITY FAILURE: ${label} handle ${handle} was publicly decryptable!`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith("SECURITY FAILURE")) throw err;
    console.log(`[privacy OK] ${label} public decryption denied (${msg})`);
    return msg;
  }
}

async function main() {
  const pk = process.env.PRIVATE_KEY as Hex | undefined;
  if (!pk) {
    throw new Error("PRIVATE_KEY env var is required (source .env first)");
  }

  const deploymentsPath = resolve(process.cwd(), "contracts/deployments/bsc-testnet.json");
  const deployments = JSON.parse(readFileSync(deploymentsPath, "utf8")) as DeploymentsJson;

  const portal = deployments.flap.portal;
  const tokenImpl = deployments.flap.tokenImpl;
  const quoteUsd = deployments.flap.quoteUsd;
  const v2Router = deployments.flap.v2Router;
  const cUsd = deployments.cipherraise.confidentialQuoteToken;
  const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter;
  const vaultFactory = deployments.cipherraise.crowdTaxVaultFactory;
  const factory = deployments.cipherraise.launcherFactory;

  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const chain = {
    id: 97,
    name: "BNB Smart Chain Testnet",
    nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  } as const;

  const alice = privateKeyToAccount(pk);
  const bob = privateKeyToAccount(generatePrivateKey());
  const aliceDest = getContractAddress({ from: alice.address, nonce: 999901n });
  const bobDest = getContractAddress({ from: bob.address, nonce: 999902n });

  const publicClient = createPublicClient({ chain, transport: http(rpc) });
  const aliceWallet = createWalletClient({ account: alice, chain, transport: http(rpc) });
  const bobWallet = createWalletClient({ account: bob, chain, transport: http(rpc) });

  const startBalance = await publicClient.getBalance({ address: alice.address });
  console.log("Deployer/Alice:", alice.address, "start balance:", formatEther(startBalance), "tBNB");
  console.log("Ephemeral Bob:", bob.address, "aliceDest:", aliceDest, "bobDest:", bobDest);

  const sdkAlice = new ZamaSDK(
    createConfig({ chains: [bscTestnet], publicClient, walletClient: aliceWallet, relayers: { [bscTestnet.id]: node() } })
  );
  const sdkBob = new ZamaSDK(
    createConfig({ chains: [bscTestnet], publicClient, walletClient: bobWallet, relayers: { [bscTestnet.id]: node() } })
  );

  const txHashes: Record<string, Hex> = {};
  const gasUsed: Record<string, string> = {};

  async function sendAndWait(
    label: string,
    wallet: typeof aliceWallet,
    params: Parameters<typeof aliceWallet.writeContract>[0]
  ) {
    const hash = await wallet.writeContract(params);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      throw new Error(`${label} reverted (tx=${hash})`);
    }
    txHashes[label] = hash;
    gasUsed[label] = receipt.gasUsed.toString();
    console.log(`[tx OK] ${label}: ${hash} (gas=${receipt.gasUsed})`);
    return receipt;
  }

  function decodeCreatedLauncher(receipt: Awaited<ReturnType<typeof publicClient.waitForTransactionReceipt>>): Address {
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() === factory.toLowerCase()) {
        try {
          const decoded = decodeEventLog({ abi: FACTORY_ABI, data: log.data, topics: log.topics });
          if (decoded.eventName === "ConfidentialLauncherCreated") {
            return decoded.args.launcher;
          }
        } catch {
          // ignore other events
        }
      }
    }
    throw new Error("ConfidentialLauncherCreated event not found");
  }

  try {
    // 0. Fund ephemeral Bob with gas
    const fundHash = await aliceWallet.sendTransaction({ to: bob.address, value: parseEther("0.005") });
    const fundRcpt = await publicClient.waitForTransactionReceipt({ hash: fundHash });
    txHashes.fundBobGas = fundHash;
    gasUsed.fundBobGas = fundRcpt.gasUsed.toString();

    const saltLockFee = await publicClient.readContract({
      address: portal,
      abi: PORTAL_ABI,
      functionName: "SALT_LOCK_FEE",
    });

    // =========================================================================
    // RUN 1: Full Phase 3 Raise -> Unwrap -> Launch (0x7777) -> Claims -> Swap Tax -> Vault Dividend
    // =========================================================================
    // Run 1 launches with a public creator share so the live run proves the vesting wallet: 10% over the 30-day minimum.
    const CREATOR_BPS = 1000;
    const VESTING_SECONDS = 30 * 24 * 60 * 60;
    const mined1 = mineTaxTokenSalt(portal, tokenImpl);
    console.log("[Run 1] Mined 0x7777 salt:", mined1.salt, "predictedToken:", mined1.predictedToken);

    const cfg1 = encodeAbiParameters(
      parseAbiParameters(
        "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration)"
      ),
      [
        {
          name: "CipherRaiseLive",
          symbol: "CRLIVE",
          meta: "ipfs://cipherraise-v2-testnet-e2e",
          salt: mined1.salt,
          minRaise: 2_000_000_000n, // 2,000 USD (above the measured $1,500 Flap floor plus a 30% margin)
          hardCap: 3_000_000_000n, // 3,000 USD
          walletCap: 1_500_000_000n, // 1,500 USD
          saleDuration: 150,
          quoteAdapter,
          vaultFactory,
          auditor: zeroAddress,
          creatorBps: CREATOR_BPS,
          vestingDuration: VESTING_SECONDS,
        },
      ]
    );

    const r1NewReceipt = await sendAndWait("run1_newLauncher", aliceWallet, {
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [factory, cfg1],
      value: saltLockFee,
      gas: 1_800_000n,
    });
    const launcher1 = decodeCreatedLauncher(r1NewReceipt);
    const ver1 = await publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "version" });
    if (ver1 !== "v3.0.0") throw new Error(`Expected launcher version v3.0.0, got ${ver1}`);
    const deadline1 = await publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "saleDeadline" });
    console.log("[Run 1] Created Launcher:", launcher1, "version:", ver1, "saleDeadline:", deadline1.toString());

    // Mint & wrap USD for Alice (2,000) and Bob (1,000)
    await sendAndWait("run1_aliceMintUsd", aliceWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "mint",
      args: [alice.address, parseEther("2000")],
      gas: 200_000n,
    });
    await sendAndWait("run1_aliceApproveUsd", aliceWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "approve",
      args: [cUsd, parseEther("2000")],
      gas: 100_000n,
    });
    await sendAndWait("run1_aliceWrapCUsd", aliceWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "wrap",
      args: [alice.address, parseEther("2000")],
      gas: 1_500_000n,
    });

    await sendAndWait("run1_bobMintUsd", bobWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "mint",
      args: [bob.address, parseEther("1000")],
      gas: 200_000n,
    });
    await sendAndWait("run1_bobApproveUsd", bobWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "approve",
      args: [cUsd, parseEther("1000")],
      gas: 100_000n,
    });
    await sendAndWait("run1_bobWrapCUsd", bobWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "wrap",
      args: [bob.address, parseEther("1000")],
      gas: 1_500_000n,
    });

    // Encrypted contributions: Alice 1,250 cUSD, Bob 750 cUSD, Alice over-cap 500 cUSD (silent refund)
    const tEnc = performance.now();
    const encAlice1 = await sdkAlice.encrypt({
      values: [{ value: 1_250_000_000n, type: "euint64" }],
      contractAddress: cUsd,
      userAddress: alice.address,
    });
    const encryptMs1 = Math.round(performance.now() - tEnc);

    await sendAndWait("run1_aliceContribute1250", aliceWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialTransferAndCall",
      args: [launcher1, encAlice1.encryptedValues[0], encAlice1.inputProof, "0x"],
      gas: 3_500_000n,
    });

    const encBob = await sdkBob.encrypt({
      values: [{ value: 750_000_000n, type: "euint64" }],
      contractAddress: cUsd,
      userAddress: bob.address,
    });
    await sendAndWait("run1_bobContribute750", bobWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialTransferAndCall",
      args: [launcher1, encBob.encryptedValues[0], encBob.inputProof, "0x"],
      gas: 3_500_000n,
    });

    const encAliceOver = await sdkAlice.encrypt({
      values: [{ value: 500_000_000n, type: "euint64" }],
      contractAddress: cUsd,
      userAddress: alice.address,
    });
    await sendAndWait("run1_aliceOverCap500", aliceWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialTransferAndCall",
      args: [launcher1, encAliceOver.encryptedValues[0], encAliceOver.inputProof, "0x"],
      gas: 3_500_000n,
    });

    // Wait for saleDeadline & close
    while (true) {
      const blk = await publicClient.getBlock({ blockTag: "latest" });
      if (blk.timestamp >= deadline1) break;
      console.log(`[Run 1] Waiting for saleDeadline (${Number(deadline1 - blk.timestamp)}s left)...`);
      await sleep(3000);
    }
    await sendAndWait("run1_close", aliceWallet, {
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "close",
      gas: 1_500_000n,
    });

    const totalHandle1 = await publicClient.readContract({
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "totalRaised",
    });
    const decTotal1 = await decryptWithRetry(sdkAlice, totalHandle1, "run1_totalRaised");
    const plainTotal1 = BigInt(decTotal1.res.clearValues[totalHandle1]);
    if (plainTotal1 !== 2_000_000_000n) {
      throw new Error(`Expected total 2000000000n, got ${plainTotal1}`);
    }
    console.log(`[Run 1] Public decrypt totalRaised=${plainTotal1} in ${decTotal1.ms}ms`);

    await sendAndWait("run1_finalize", aliceWallet, {
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "finalize",
      args: [plainTotal1, decTotal1.res.decryptionProof],
      gas: 2_000_000n,
    });

    const reqId1 = await publicClient.readContract({
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "unwrapRequestId",
    });
    const decUnwrap1 = await decryptWithRetry(sdkAlice, reqId1, "run1_unwrapRequestId");
    const plainUnwrap1 = BigInt(decUnwrap1.res.clearValues[reqId1]);
    if (plainUnwrap1 !== 2_000_000_000n) {
      throw new Error(`Expected unwrap 2000000000n, got ${plainUnwrap1}`);
    }
    console.log(`[Run 1] Public decrypt unwrapRequest=${plainUnwrap1} in ${decUnwrap1.ms}ms`);

    await sendAndWait("run1_finalizeUnwrap", aliceWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "finalizeUnwrap",
      args: [reqId1, plainUnwrap1, decUnwrap1.res.decryptionProof],
      gas: 1_500_000n,
    });

    await sendAndWait("run1_launch", aliceWallet, {
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "launch",
      gas: 12_000_000n,
    });

    const [launchedToken, launchedPool, shareToken, taxVault, reservedUnits] = await Promise.all([
      publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
      publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "launchedPool" }),
      publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "shareToken" }),
      publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "taxVault" }),
      publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
    ]);
    if (!launchedToken.toLowerCase().endsWith("7777")) {
      throw new Error(`Token ${launchedToken} does not end in 7777`);
    }
    if (launchedPool === zeroAddress || shareToken === zeroAddress || taxVault === zeroAddress) {
      throw new Error("Launch produced zero pool/shareToken/taxVault");
    }
    console.log("[Run 1] Launched on Flap Portal!", {
      launchedToken,
      launchedPool,
      shareToken,
      taxVault,
      reservedUnits: reservedUnits.toString(),
    });

    // The creator share: held by a vesting wallet owned by the creator, the launcher keeps no plain tokens, and the
    // wrapper holds the rest, so contributors' claims are sized from the smaller amount.
    const SUPPLY_FOR_RAISE = 500_000_000n * 10n ** 18n;
    const tranche = (SUPPLY_FOR_RAISE * BigInt(CREATOR_BPS)) / 10_000n;
    const vestingWallet = await publicClient.readContract({ address: launcher1, abi: LAUNCHER_ABI, functionName: "vestingWallet" });
    if (vestingWallet === zeroAddress) throw new Error("Expected a vesting wallet for the creator share");
    const [walletOwner, walletStart, walletDuration, walletBalance, launcherPlain, wrapperBalance] = await Promise.all([
      publicClient.readContract({ address: vestingWallet, abi: VESTING_WALLET_ABI, functionName: "owner" }),
      publicClient.readContract({ address: vestingWallet, abi: VESTING_WALLET_ABI, functionName: "start" }),
      publicClient.readContract({ address: vestingWallet, abi: VESTING_WALLET_ABI, functionName: "duration" }),
      publicClient.readContract({ address: launchedToken, abi: USD_ABI, functionName: "balanceOf", args: [vestingWallet] }),
      publicClient.readContract({ address: launchedToken, abi: USD_ABI, functionName: "balanceOf", args: [launcher1] }),
      publicClient.readContract({ address: launchedToken, abi: USD_ABI, functionName: "balanceOf", args: [shareToken] }),
    ]);
    if (walletOwner.toLowerCase() !== alice.address.toLowerCase()) throw new Error(`Vesting wallet owner ${walletOwner} is not the creator`);
    if (walletDuration !== BigInt(VESTING_SECONDS)) throw new Error(`Vesting duration ${walletDuration} differs from ${VESTING_SECONDS}`);
    if (walletBalance !== tranche) throw new Error(`Vesting wallet holds ${walletBalance}, expected ${tranche}`);
    if (launcherPlain !== 0n) throw new Error(`Launcher kept ${launcherPlain} plain tokens`);
    if (wrapperBalance !== SUPPLY_FOR_RAISE - tranche) throw new Error(`Share wrapper holds ${wrapperBalance}, expected ${SUPPLY_FOR_RAISE - tranche}`);
    if (reservedUnits !== (SUPPLY_FOR_RAISE - tranche) / 10n ** 12n) throw new Error(`reservedUnits ${reservedUnits} is not sized from the wrapped amount`);
    console.log("[Run 1] Creator share vested:", { vestingWallet, start: walletStart.toString(), tranche: tranche.toString() });

    // A little has vested since launch: the creator can release it, and only that.
    const releasableNow = await publicClient.readContract({ address: vestingWallet, abi: VESTING_WALLET_ABI, functionName: "releasable", args: [launchedToken] });
    if (releasableNow === 0n || releasableNow >= tranche) throw new Error(`Unexpected releasable amount ${releasableNow}`);
    await sendAndWait("run1_creatorRelease", aliceWallet, {
      address: vestingWallet,
      abi: VESTING_WALLET_ABI,
      functionName: "release",
      args: [launchedToken],
      gas: 300_000n,
    });
    const releasedAfter = await publicClient.readContract({ address: vestingWallet, abi: VESTING_WALLET_ABI, functionName: "released", args: [launchedToken] });
    if (releasedAfter < releasableNow || releasedAfter >= tranche) throw new Error(`Released ${releasedAfter} after release`);

    // Self-directed claimTo for Alice
    await sendAndWait("run1_aliceClaimTo", aliceWallet, {
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "claimTo",
      args: [aliceDest],
      gas: 3_000_000n,
    });

    // EIP-712 claimToWithSig for Bob relayed by Alice + recipient-tamper check
    const bobNonce = await publicClient.readContract({
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "claimNonces",
      args: [bob.address],
    });
    const sigDeadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    // Bob names Alice as the only wallet allowed to submit this claim.
    const sigB = await bobWallet.signTypedData(
      claimTypedData({
        kind: "launcher",
        chainId: 97,
        verifyingContract: launcher1,
        contributor: bob.address,
        recipient: bobDest,
        relayer: alice.address,
        nonce: bobNonce,
        deadline: sigDeadline,
      }),
    );

    let tamperReverted = false;
    try {
      await publicClient.simulateContract({
        address: launcher1,
        abi: LAUNCHER_ABI,
        functionName: "claimToWithSig",
        args: [bob.address, alice.address, alice.address, sigDeadline, sigB],
        account: alice.address,
      });
      throw new Error("SECURITY FAILURE: Tampered recipient claimToWithSig did not revert");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("SECURITY FAILURE")) throw err;
      tamperReverted = true;
      console.log("[Run 1] EIP-712 recipient-tamper simulation reverted cleanly");
    }

    // A wallet other than the named relayer cannot submit the voucher, even with the exact signed arguments.
    try {
      await publicClient.simulateContract({
        address: launcher1,
        abi: LAUNCHER_ABI,
        functionName: "claimToWithSig",
        args: [bob.address, bobDest, alice.address, sigDeadline, sigB],
        account: bob.address,
      });
      throw new Error("SECURITY FAILURE: Claim submitted by a wallet other than the named relayer did not revert");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("SECURITY FAILURE")) throw err;
      console.log("[Run 1] Unnamed-relayer simulation reverted cleanly");
    }

    await sendAndWait("run1_bobClaimToWithSig", aliceWallet, {
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "claimToWithSig",
      args: [bob.address, bobDest, alice.address, sigDeadline, sigB],
      gas: 4_000_000n,
    });

    // Negative privacy checks on launcher contributions and shareToken balances
    const aliceContribHandle = await publicClient.readContract({
      address: launcher1,
      abi: LAUNCHER_ABI,
      functionName: "contributions",
      args: [alice.address],
    });
    const aliceShareHandle = await publicClient.readContract({
      address: shareToken,
      abi: CQUOTE_ABI,
      functionName: "confidentialBalanceOf",
      args: [aliceDest],
    });
    const bobShareHandle = await publicClient.readContract({
      address: shareToken,
      abi: CQUOTE_ABI,
      functionName: "confidentialBalanceOf",
      args: [bobDest],
    });
    await assertPrivateHandleDenied(sdkAlice, aliceContribHandle, "aliceContribution");
    await assertPrivateHandleDenied(sdkAlice, aliceShareHandle, "aliceShareBalance");
    await assertPrivateHandleDenied(sdkAlice, bobShareHandle, "bobShareBalance");

    // Real PancakeSwap V2 buy & sell -> CrowdTaxVault dividend sync & claim
    await sendAndWait("run1_swapMintUsd", aliceWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "mint",
      args: [alice.address, parseEther("3000")],
      gas: 200_000n,
    });
    await sendAndWait("run1_swapApproveUsd", aliceWallet, {
      address: quoteUsd,
      abi: USD_ABI,
      functionName: "approve",
      args: [v2Router, parseEther("3000")],
      gas: 100_000n,
    });
    const swapDeadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    await sendAndWait("run1_v2BuyToken", aliceWallet, {
      address: v2Router,
      abi: ROUTER_ABI,
      functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
      args: [parseEther("2500"), 0n, [quoteUsd, launchedToken], alice.address, swapDeadline],
      gas: 2_000_000n,
    });

    const boughtTokens = await publicClient.readContract({
      address: launchedToken,
      abi: USD_ABI,
      functionName: "balanceOf",
      args: [alice.address],
    });
    if (boughtTokens === 0n) throw new Error("V2 buy produced 0 tokens");
    await sendAndWait("run1_swapApproveToken", aliceWallet, {
      address: launchedToken,
      abi: USD_ABI,
      functionName: "approve",
      args: [v2Router, boughtTokens],
      gas: 100_000n,
    });
    await sendAndWait("run1_v2SellToken", aliceWallet, {
      address: v2Router,
      abi: ROUTER_ABI,
      functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
      args: [(boughtTokens * 8n) / 10n, 0n, [launchedToken, quoteUsd], alice.address, swapDeadline],
      gas: 3_000_000n,
    });

    await sendAndWait("run1_vaultSyncRevenue", aliceWallet, {
      address: taxVault,
      abi: VAULT_ABI,
      functionName: "syncRevenue",
      gas: 3_000_000n,
    });
    const syncedUnits = await publicClient.readContract({
      address: taxVault,
      abi: VAULT_ABI,
      functionName: "totalRevenueSynced",
    });
    if (syncedUnits === 0n) {
      throw new Error("Expected CrowdTaxVault.totalRevenueSynced() > 0 after V2 swaps");
    }
    console.log("[Run 1] CrowdTaxVault synced cUSD dividend units:", syncedUnits.toString());

    await sendAndWait("run1_vaultAliceClaimTo", aliceWallet, {
      address: taxVault,
      abi: VAULT_ABI,
      functionName: "claimTo",
      args: [aliceDest],
      gas: 3_500_000n,
    });
    const aliceTaxHandle = await publicClient.readContract({
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialBalanceOf",
      args: [aliceDest],
    });
    await assertPrivateHandleDenied(sdkAlice, aliceTaxHandle, "aliceTaxDividend");

    // =========================================================================
    // RUN 2: Live Below-minRaise Refund Verification
    // =========================================================================
    const mined2 = mineTaxTokenSalt(portal, tokenImpl);
    const cfg2 = encodeAbiParameters(
      parseAbiParameters(
        "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration)"
      ),
      [
        {
          name: "CipherRefund",
          symbol: "CREF",
          meta: "ipfs://cipherraise-refund-e2e",
          salt: mined2.salt,
          minRaise: 2_000_000_000n,
          hardCap: 3_000_000_000n,
          walletCap: 1_500_000_000n,
          saleDuration: 75,
          quoteAdapter,
          vaultFactory,
          auditor: zeroAddress,
          creatorBps: 0,
          vestingDuration: 0,
        },
      ]
    );
    const r2NewReceipt = await sendAndWait("run2_newLauncher", aliceWallet, {
      address: portal,
      abi: PORTAL_ABI,
      functionName: "newLauncher",
      args: [factory, cfg2],
      value: saltLockFee,
      gas: 1_800_000n,
    });
    const launcher2 = decodeCreatedLauncher(r2NewReceipt);
    const deadline2 = await publicClient.readContract({ address: launcher2, abi: LAUNCHER_ABI, functionName: "saleDeadline" });
    console.log("[Run 2] Created Below-Min Launcher:", launcher2, "saleDeadline:", deadline2.toString());

    const encRefund = await sdkAlice.encrypt({
      values: [{ value: 100_000_000n, type: "euint64" }],
      contractAddress: cUsd,
      userAddress: alice.address,
    });
    await sendAndWait("run2_aliceContribute100", aliceWallet, {
      address: cUsd,
      abi: CQUOTE_ABI,
      functionName: "confidentialTransferAndCall",
      args: [launcher2, encRefund.encryptedValues[0], encRefund.inputProof, "0x"],
      gas: 3_500_000n,
    });

    while (true) {
      const blk = await publicClient.getBlock({ blockTag: "latest" });
      if (blk.timestamp >= deadline2) break;
      console.log(`[Run 2] Waiting for saleDeadline (${Number(deadline2 - blk.timestamp)}s left)...`);
      await sleep(3000);
    }
    await sendAndWait("run2_close", aliceWallet, {
      address: launcher2,
      abi: LAUNCHER_ABI,
      functionName: "close",
      gas: 1_500_000n,
    });

    const totalHandle2 = await publicClient.readContract({
      address: launcher2,
      abi: LAUNCHER_ABI,
      functionName: "totalRaised",
    });
    const decTotal2 = await decryptWithRetry(sdkAlice, totalHandle2, "run2_totalRaised");
    const plainTotal2 = BigInt(decTotal2.res.clearValues[totalHandle2]);
    if (plainTotal2 !== 100_000_000n) {
      throw new Error(`Expected Run 2 total 100000000n, got ${plainTotal2}`);
    }

    await sendAndWait("run2_finalize", aliceWallet, {
      address: launcher2,
      abi: LAUNCHER_ABI,
      functionName: "finalize",
      args: [plainTotal2, decTotal2.res.decryptionProof],
      gas: 1_500_000n,
    });
    const state2 = Number(
      await publicClient.readContract({ address: launcher2, abi: LAUNCHER_ABI, functionName: "state" })
    );
    if (state2 !== 2) throw new Error(`Expected Run 2 state=2 (Refunding), got ${state2}`);

    await sendAndWait("run2_refund", aliceWallet, {
      address: launcher2,
      abi: LAUNCHER_ABI,
      functionName: "refund",
      gas: 2_500_000n,
    });
    const isRefunded = await publicClient.readContract({
      address: launcher2,
      abi: LAUNCHER_ABI,
      functionName: "refunded",
      args: [alice.address],
    });
    if (!isRefunded) throw new Error("Expected Run 2 refunded(alice) == true");

    const endBalance = await publicClient.getBalance({ address: alice.address });
    const summary = {
      chainId: 97,
      deployer: alice.address,
      ephemeralBob: bob.address,
      aliceDest,
      bobDest,
      run1: {
        launcher: launcher1,
        salt: mined1.salt,
        launchedToken,
        launchedPool,
        shareToken,
        taxVault,
        reservedUnits: reservedUnits.toString(),
        revealedTotal: plainTotal1.toString(),
        tamperReverted,
        vaultTotalRevenueSynced: syncedUnits.toString(),
        handles: {
          totalHandle: totalHandle1,
          unwrapRequestId: reqId1,
          aliceContribHandle,
          aliceShareHandle,
          bobShareHandle,
          aliceTaxHandle,
        },
        timingsMs: {
          encrypt: encryptMs1,
          decryptTotal: decTotal1.ms,
          decryptUnwrap: decUnwrap1.ms,
        },
      },
      run2: {
        launcher: launcher2,
        salt: mined2.salt,
        revealedTotal: plainTotal2.toString(),
        stateAfterFinalize: state2,
        refunded: isRefunded,
        timingsMs: {
          decryptTotal: decTotal2.ms,
        },
      },
      txHashes,
      gasUsed,
      spentTbnb: formatEther(startBalance - endBalance),
    };

    console.log("\n=== LIVE PHASE 3 E2E SUMMARY JSON ===");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    sdkAlice.terminate();
    sdkBob.terminate();
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
