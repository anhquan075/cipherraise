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
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

interface DeploymentsJson {
  chainId: number;
  network: string;
  flap: {
    portal: Address;
    guardian: Address;
    tokenImpl: Address;
    quoteUsd: Address;
  };
  cipherraise: {
    confidentialQuoteToken: Address | null;
    erc20QuoteAdapter: Address | null;
    launcherFactory: Address | null;
    launcherBeacon: Address | null;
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
  "function contributorCount() view returns (uint256)",
  "function totalRaised() view returns (bytes32)",
  "function contributions(address) view returns (bytes32)",
  "function state() view returns (uint8)",
  "function revealedTotal() view returns (uint64)",
  "function close()",
  "function finalize(uint64 plainTotal, bytes decryptionProof)",
]);

const USD_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);

const CQUOTE_ABI = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)",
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

async function main() {
  const pk = process.env.PRIVATE_KEY as Hex | undefined;
  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is required (use node --env-file=.env)");
  }

  const deploymentsPath = resolve(process.cwd(), "contracts/deployments/bsc-testnet.json");
  const deployments = JSON.parse(readFileSync(deploymentsPath, "utf8")) as DeploymentsJson;

  const portal = deployments.flap.portal;
  const tokenImpl = deployments.flap.tokenImpl;
  const quoteUsd = deployments.flap.quoteUsd;
  const cQuote = deployments.cipherraise.confidentialQuoteToken;
  const quoteAdapter = deployments.cipherraise.erc20QuoteAdapter;
  const factory = deployments.cipherraise.launcherFactory;

  if (!cQuote || !quoteAdapter || !factory) {
    throw new Error("CipherRaise contracts not yet deployed in contracts/deployments/bsc-testnet.json");
  }

  const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
  const account = privateKeyToAccount(pk);

  const chain = {
    id: 97,
    name: "BNB Smart Chain Testnet",
    nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  } as const;

  const publicClient = createPublicClient({ chain, transport: http(rpc) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpc) });

  const startBalance = await publicClient.getBalance({ address: account.address });
  console.log("Deployer:", account.address, "start balance:", formatEther(startBalance), "tBNB");

  const config = createConfig({
    chains: [bscTestnet],
    publicClient,
    walletClient,
    relayers: { [bscTestnet.id]: node() },
  });
  const sdk = new ZamaSDK(config);

  const txHashes: Record<string, Hex> = {};
  const gasUsed: Record<string, string> = {};

  async function sendAndWait(
    label: string,
    params: Parameters<typeof walletClient.writeContract>[0]
  ) {
    const hash = await walletClient.writeContract(params);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      throw new Error(`${label} reverted (tx=${hash})`);
    }
    txHashes[label] = hash;
    gasUsed[label] = receipt.gasUsed.toString();
    console.log(`[tx OK] ${label}: ${hash} (gas=${receipt.gasUsed})`);
    return receipt;
  }

  try {
    const resumeLauncher = process.env.RESUME_LAUNCHER as Address | undefined;
    let launcherAddr: Address | undefined = resumeLauncher;
    let mined: ReturnType<typeof mineTaxTokenSalt> | undefined;
    let encrypt1Ms = 0;
    let encrypt2Ms = 0;
    let saleDeadline: bigint;

    if (resumeLauncher) {
      saleDeadline = await publicClient.readContract({
        address: resumeLauncher,
        abi: LAUNCHER_ABI,
        functionName: "saleDeadline",
      });
      console.log("Resuming existing Launcher:", resumeLauncher, "saleDeadline:", saleDeadline.toString());
    } else {
      // 1. Mine 0x7777 vanity salt
      mined = mineTaxTokenSalt(portal, tokenImpl);
      console.log("1. Mined 0x7777 salt:", mined.salt, "predicted token:", mined.predictedToken, "attempts:", mined.attempts);

      // 2. Create live Beacon-proxy launcher via Flap Portal
      const raiseConfigEncoded = encodeAbiParameters(
        parseAbiParameters(
          "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor)"
        ),
        [
          {
            name: "CipherLiveSmoke",
            symbol: "CLIVE",
            meta: "ipfs://cipherraise-live-smoke",
            salt: mined.salt,
            minRaise: 5_000_000n,
            hardCap: 20_000_000n,
            walletCap: 10_000_000n,
            saleDuration: 120,
            quoteAdapter,
            vaultFactory: zeroAddress,
            auditor: zeroAddress,
          },
        ]
      );

      const newLauncherReceipt = await sendAndWait("newLauncher", {
        address: portal,
        abi: PORTAL_ABI,
        functionName: "newLauncher",
        args: [factory, raiseConfigEncoded],
        value: parseEther("0.005"),
        gas: 1_500_000n,
      });

      for (const log of newLauncherReceipt.logs) {
        if (log.address.toLowerCase() === factory.toLowerCase()) {
          try {
            const decoded = decodeEventLog({
              abi: FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === "ConfidentialLauncherCreated") {
              launcherAddr = decoded.args.launcher;
            }
          } catch {
            // ignore other events
          }
        }
      }
      if (!launcherAddr) throw new Error("ConfidentialLauncherCreated event not found");

      const version = await publicClient.readContract({
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "version",
      });
      if (version !== "v1.1.0") {
        throw new Error(`Expected launcher version v1.1.0, got ${version}`);
      }
      const descRaw = await publicClient.readContract({
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "description",
      });
      JSON.parse(descRaw);
      saleDeadline = await publicClient.readContract({
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "saleDeadline",
      });
      console.log("2. Created Launcher:", launcherAddr, "version:", version, "saleDeadline:", saleDeadline.toString());

      // 3. Mint free Flap USD & wrap to cUSD
      const wrapAmount = parseEther("50");
      await sendAndWait("usdMint", {
        address: quoteUsd,
        abi: USD_ABI,
        functionName: "mint",
        args: [account.address, wrapAmount],
        gas: 200_000n,
      });
      await sendAndWait("usdApprove", {
        address: quoteUsd,
        abi: USD_ABI,
        functionName: "approve",
        args: [cQuote, wrapAmount],
        gas: 100_000n,
      });
      await sendAndWait("wrapCUsd", {
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "wrap",
        args: [account.address, wrapAmount],
        gas: 1_500_000n,
      });

      // 4. Live encrypted valid contribution (6 cUSD)
      const tEnc1 = performance.now();
      const enc1 = await sdk.encrypt({
        values: [{ value: 6_000_000n, type: "euint64" }],
        contractAddress: cQuote,
        userAddress: account.address,
      });
      encrypt1Ms = Math.round(performance.now() - tEnc1);
      console.log(`4a. SDK encrypt(6 cUSD) took ${encrypt1Ms} ms`);

      await sendAndWait("contributeValid6", {
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "confidentialTransferAndCall",
        args: [launcherAddr, enc1.encryptedValues[0], enc1.inputProof, "0x"],
        gas: 3_000_000n,
      });

      const countAfter1 = await publicClient.readContract({
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "contributorCount",
      });
      if (countAfter1 !== 1n) {
        throw new Error(`Expected contributorCount === 1n, got ${countAfter1}`);
      }
      console.log("4b. contributorCount:", countAfter1.toString());

      // 5. Live encrypted over-cap silent refund (8 cUSD; 6 + 8 = 14 > walletCap = 10)
      const tEnc2 = performance.now();
      const enc2 = await sdk.encrypt({
        values: [{ value: 8_000_000n, type: "euint64" }],
        contractAddress: cQuote,
        userAddress: account.address,
      });
      encrypt2Ms = Math.round(performance.now() - tEnc2);
      console.log(`5a. SDK encrypt(8 cUSD over-cap) took ${encrypt2Ms} ms`);

      await sendAndWait("contributeOverCap8", {
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "confidentialTransferAndCall",
        args: [launcherAddr, enc2.encryptedValues[0], enc2.inputProof, "0x"],
        gas: 3_000_000n,
      });
      console.log("5b. Over-cap contribution succeeded cleanly (silent encrypted refund, no revert)");
    }

    if (!launcherAddr) throw new Error("Missing launcherAddr");

    // 6. Wait for deadline & call close() if still Open
    const currentState = Number(
      await publicClient.readContract({
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "state",
      })
    );
    if (currentState === 0) {
      while (true) {
        const blk = await publicClient.getBlock({ blockTag: "latest" });
        if (blk.timestamp >= saleDeadline) {
          break;
        }
        const remaining = Number(saleDeadline - blk.timestamp);
        console.log(`6a. Waiting for saleDeadline (${remaining}s left)...`);
        await sleep(3000);
      }

      await sendAndWait("close", {
        address: launcherAddr,
        abi: LAUNCHER_ABI,
        functionName: "close",
        gas: 1_500_000n,
      });
    } else {
      console.log(`6a. Skipping close(): launcher already in state=${currentState}`);
    }

    const totalHandle = await publicClient.readContract({
      address: launcherAddr,
      abi: LAUNCHER_ABI,
      functionName: "totalRaised",
    });
    console.log("6b. Launcher closed; totalRaised handle:", totalHandle);

    // 7. Live Zama Testnet Relayer public decryption with bounded retry
    let decryptResult: Awaited<ReturnType<typeof sdk.decryption.decryptPublicValues>> | undefined;
    let decryptPublicMs = 0;
    let decryptAttempts = 0;
    const tDecStart = performance.now();

    for (let attempt = 1; attempt <= 12; attempt++) {
      decryptAttempts = attempt;
      try {
        decryptResult = await sdk.decryption.decryptPublicValues([totalHandle]);
        decryptPublicMs = Math.round(performance.now() - tDecStart);
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(`7. Relayer attempt ${attempt}/12 failed (${msg}); retrying in 5s...`);
        if (attempt === 12) throw err;
        await sleep(5000);
      }
    }

    if (!decryptResult) throw new Error("Unreachable: missing decryptResult");
    const plainTotal = BigInt(decryptResult.clearValues[totalHandle]);
    if (plainTotal !== 6_000_000n) {
      throw new Error(`Expected revealed total 6000000n, got ${plainTotal}`);
    }
    console.log(`7. Relayer decryptPublicValues succeeded in ${decryptPublicMs} ms (attempt ${decryptAttempts}), clearTotal=${plainTotal}`);

    // 8. Live on-chain KMSVerifier finalization
    await sendAndWait("finalize", {
      address: launcherAddr,
      abi: LAUNCHER_ABI,
      functionName: "finalize",
      args: [plainTotal, decryptResult.decryptionProof],
      gas: 1_500_000n,
    });

    const finalState = await publicClient.readContract({
      address: launcherAddr,
      abi: LAUNCHER_ABI,
      functionName: "state",
    });
    const revealedTotal = await publicClient.readContract({
      address: launcherAddr,
      abi: LAUNCHER_ABI,
      functionName: "revealedTotal",
    });
    if (Number(finalState) !== 3 || revealedTotal !== 6_000_000n) {
      throw new Error(`Unexpected post-finalize state=${finalState}, revealedTotal=${revealedTotal}`);
    }
    console.log("8. Finalized on-chain! state=3 (Unwrapping), revealedTotal=", revealedTotal.toString());

    // 9. Negative privacy check: individual contribution must NOT be publicly decryptable
    const contribHandle = await publicClient.readContract({
      address: launcherAddr,
      abi: LAUNCHER_ABI,
      functionName: "contributions",
      args: [account.address],
    });

    let negativeCheckDenied = false;
    let negativeCheckError = "";
    try {
      await sdk.decryption.decryptPublicValues([contribHandle]);
      throw new Error("SECURITY FAILURE: Individual contribution handle was publicly decryptable!");
    } catch (err) {
      negativeCheckError = err instanceof Error ? err.message : String(err);
      if (negativeCheckError.startsWith("SECURITY FAILURE")) throw err;
      negativeCheckDenied = true;
    }
    console.log("9. Negative privacy check PASSED (public decrypt of individual contribution denied):", negativeCheckError);

    const endBalance = await publicClient.getBalance({ address: account.address });
    const summary = {
      chainId: 97,
      deployer: account.address,
      launcher: launcherAddr,
      predictedToken: mined?.predictedToken ?? null,
      salt: mined?.salt ?? null,
      totalHandle,
      contribHandle,
      revealedTotal: revealedTotal.toString(),
      state: Number(finalState),
      timingsMs: {
        encrypt1: encrypt1Ms,
        encrypt2: encrypt2Ms,
        decryptPublicTotal: decryptPublicMs,
        decryptAttempts,
      },
      negativePrivacyCheck: {
        denied: negativeCheckDenied,
        error: negativeCheckError,
      },
      txHashes,
      gasUsed,
      startBalanceTbnb: formatEther(startBalance),
      endBalanceTbnb: formatEther(endBalance),
      spentTbnb: formatEther(startBalance - endBalance),
    };

    console.log("\n=== LIVE SUMMARY JSON ===");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    sdk.terminate();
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
