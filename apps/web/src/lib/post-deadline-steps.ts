import type { Address, Hex, PublicClient, WalletClient } from "viem";
import { ADAPTER_ABI, CQUOTE_ABI, ERC20_ABI, LAUNCHER_ABI, PRICE_LAUNCHER_ABI } from "./contracts";
import type { LauncherKind } from "./launcher-kind";
import { OPENFOUR_LAUNCHER_ABI, OPENFOUR_LAUNCH_GAS } from "./openfour";
import { decryptPublicHandleWithRetry, decryptPublicHandlesWithRetry } from "./zama";
import { waitForRaiseTx } from "./raise-receipts";
import { recoveryWindow, splitTotal } from "./recovery";

export type PostDeadlineActionKind =
  | "wait-deadline"
  | "close"
  | "confirm-crowd"
  | "finalize"
  | "finalize-unwrap"
  | "launch"
  | "done";

export interface PostDeadlineInspection {
  state: number;
  nextAction: PostDeadlineActionKind;
  secondsToDeadline: number;
  canAbortStalledClose: boolean;
  canAbortLaunch: boolean;
  abortAt?: bigint;
  finalizedAt?: bigint;
  detail: string;
}

export async function inspectLauncherStep(
  publicClient: PublicClient,
  launcher: Address,
  target: LauncherKind = "flap",
  /** A raise with hidden price limits, whose pool depends on the price that was opened. */
  priced = false,
): Promise<PostDeadlineInspection> {
  const [st, deadline, closedAt, finalizedAt, closeTimeout, abortDelay, blk] = await Promise.all([
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "state" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "saleDeadline" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "closedAt" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "finalizedAt" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "CLOSE_TIMEOUT" }),
    publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "ABORT_LAUNCH_DELAY" }),
    publicClient.getBlock({ blockTag: "latest" }),
  ]);

  const state = Number(st);
  const now = blk.timestamp;

  if (state === 0) {
    if (now < deadline) {
      return {
        state,
        nextAction: "wait-deadline",
        secondsToDeadline: Number(deadline - now),
        canAbortStalledClose: false,
        canAbortLaunch: false,
        detail: `Raise is Open (${Number(deadline - now)}s until close becomes callable).`,
      };
    }
    return {
      state,
      nextAction: "close",
      secondsToDeadline: 0,
      canAbortStalledClose: false,
      canAbortLaunch: false,
      detail: "Deadline reached. Ready to close the raise.",
    };
  }

  if (state === 5) {
    const { abortAt, available: canAbortStalledClose } = recoveryWindow(closedAt, closeTimeout, now, true);
    return {
      state,
      nextAction: "confirm-crowd",
      secondsToDeadline: 0,
      canAbortStalledClose,
      abortAt,
      canAbortLaunch: false,
      detail: "Raise is checking minimum material contributors before revealing the total.",
    };
  }

  if (state === 1) {
    const { abortAt, available: canAbortStalledClose } = recoveryWindow(closedAt, closeTimeout, now, true);
    return {
      state,
      nextAction: "finalize",
      secondsToDeadline: 0,
      canAbortStalledClose,
      abortAt,
      canAbortLaunch: false,
      detail: "Raise is Closing. Ready to fetch Zama KMS proof for totalRaised and finalize.",
    };
  }

  if (state === 3) {
    const [adapter, pool] = await Promise.all([
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "quoteAdapter" }),
      priced
        ? publicClient.readContract({ address: launcher, abi: PRICE_LAUNCHER_ABI, functionName: "poolUnits" })
        : Promise.all([
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "hardCap" }),
        ]).then(([total, hardCap]) => splitTotal(total, hardCap).pool),
    ]);
    const [underlying, rate] = await Promise.all([
      publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
      publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "rate" }),
    ]);
    const neededWei = pool * rate;
    const underlyingBal = await publicClient.readContract({
      address: underlying,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [launcher],
    });
    if (underlyingBal < neededWei) {
      const [cQuote, reqId] = await Promise.all([
        publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "cQuote" }),
        publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" }),
      ]);
      const supportsCancel = await publicClient
        .readContract({ address: cQuote, abi: CQUOTE_ABI, functionName: "unwrapCancelled", args: [reqId] })
        .then(() => true)
        .catch(() => false);
      const { abortAt, available: canAbortLaunch } = recoveryWindow(finalizedAt, abortDelay, now, supportsCancel);
      return {
        state,
        nextAction: "finalize-unwrap",
        abortAt,
        secondsToDeadline: 0,
        canAbortStalledClose: false,
        canAbortLaunch,
        detail: supportsCancel
          ? "Waiting for cQUOTE unwrap proof from Zama KMS relayer (cancellable after 24 h)."
          : "Waiting for cQUOTE unwrap proof from Zama KMS relayer.",
      };
    }
    const { abortAt, available: canAbortLaunch } = recoveryWindow(finalizedAt, abortDelay, now, true);
    return {
      state,
      nextAction: "launch",
      abortAt,
      secondsToDeadline: 0,
      canAbortStalledClose: false,
      canAbortLaunch,
      detail: target === "openfour" ? "Unwrapped quote settled at launcher. Ready to launch on the OpenFour fork." : "Unwrapped quote settled at launcher. Ready to launch on Flap Portal.",
    };
  }

  return {
    state,
    nextAction: "done",
    finalizedAt,
    secondsToDeadline: 0,
    canAbortStalledClose: false,
    canAbortLaunch: false,
    detail: state === 4 ? (target === "openfour" ? "Token launched on the OpenFour fork." : "Token launched on Flap Portal.") : "Raise is Refunding.",
  };
}

/** The two values an OpenFour `launch` needs: the createToken arguments and the Core signer's signature over them. */
export interface OpenFourLaunchInput {
  createArgs?: Hex;
  signature?: Hex;
}

export async function runPostDeadlineStep(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  launcher: Address;
  expected: PostDeadlineActionKind;
  onStatus: (msg: string) => void;
  /** Which launcher this is. Flap by default; OpenFour changes only the launch step. */
  target?: LauncherKind;
  priced?: boolean;
  openFour?: OpenFourLaunchInput;
}) {
  const { publicClient, walletClient, launcher, onStatus, target = "flap", priced = false, openFour } = params;
  const acct = walletClient.account;
  if (!acct || await walletClient.getChainId() !== 97) throw new Error("Connect BSC Testnet wallet first");
  const checkStep = async () => {
    const info = await inspectLauncherStep(publicClient, launcher, target, priced);
    if (info.nextAction !== params.expected) {
      throw new Error("The raise advanced. Refresh the step before signing.");
    }
    return info;
  };
  const info = await checkStep();
  onStatus(info.detail);

  if (info.nextAction === "wait-deadline" || info.nextAction === "done") throw new Error("No step available.");
  const action = info.nextAction;
  const confirm = (hash: Hex) => {
    onStatus("Submitted. Waiting for a BSC Testnet receipt...");
    return waitForRaiseTx(publicClient, launcher, acct.address, action, hash);
  };

  /** Opens the price level and the demand at it together. `finalize` checks one proof over both, in this order. */
  const publishPrice = async () => {
    const read = { address: launcher, abi: PRICE_LAUNCHER_ABI } as const;
    const handles = await Promise.all([
      publicClient.readContract({ ...read, functionName: "openedLevel" }),
      publicClient.readContract({ ...read, functionName: "openedDemand" }),
    ]);
    const { clearValues: [level, demand], decryptionProof } = await decryptPublicHandlesWithRetry({
      publicClient,
      walletClient,
      handles,
      label: "final price",
      onAttempt: (a, max, err) => onStatus(err
        ? `Relayer decrypt final price retry ${a}/${max} (${err})...`
        : `Requesting Zama KMS public decryption for the final price (${a}/${max})...`),
    });
    await checkStep();
    onStatus("Review the public price in your wallet.");
    return walletClient.writeContract({
      ...read,
      functionName: "finalize",
      args: [Number(level), demand, decryptionProof],
      account: acct,
      chain: walletClient.chain,
      gas: 2_200_000n,
    });
  };

  switch (action) {
    case "close": {
      onStatus("Review closing the raise in your wallet.");
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "close",
        account: acct,
        chain: walletClient.chain,
        // Finding the price reads all eight levels, which took 1.2 million gas in the tests.
        gas: priced ? 1_900_000n : 1_200_000n,
      });
      return confirm(hash);
    }

    case "confirm-crowd": {
      const countHandle = await publicClient.readContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "nonzeroCount",
      });
      const { clearValue, decryptionProof } = await decryptPublicHandleWithRetry({
        publicClient,
        walletClient,
        handle: countHandle,
        label: "nonzeroCount",
        onAttempt: (a, max, err) =>
          onStatus(
            err
              ? `Relayer decrypt nonzeroCount retry ${a}/${max} (${err})...`
              : `Requesting Zama KMS public decryption for nonzeroCount (${a}/${max})...`
          ),
      });
      await checkStep();
      onStatus("Review confirming minimum crowd size in your wallet.");
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "confirmCrowd",
        args: [clearValue, decryptionProof],
        account: acct,
        chain: walletClient.chain,
        gas: 1_600_000n,
      });
      return confirm(hash);
    }

    case "finalize": {
      if (priced) return confirm(await publishPrice());
      const totalHandle = await publicClient.readContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "totalRaised",
      });
      const { clearValue, decryptionProof } = await decryptPublicHandleWithRetry({
        publicClient,
        walletClient,
        handle: totalHandle,
        label: "totalRaised",
        onAttempt: (a, max, err) =>
          onStatus(
            err
              ? `Relayer decrypt totalRaised retry ${a}/${max} (${err})...`
              : `Requesting Zama KMS public decryption for totalRaised (${a}/${max})...`
          ),
      });
      await checkStep();
      onStatus("Review the public total in your wallet.");
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "finalize",
        args: [clearValue, decryptionProof],
        account: acct,
        chain: walletClient.chain,
        gas: 2_200_000n,
      });
      return confirm(hash);
    }

    case "finalize-unwrap": {
      const [cQuote, reqId] = await Promise.all([
        publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "cQuote" }),
        publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "unwrapRequestId" }),
      ]);
      const { clearValue, decryptionProof } = await decryptPublicHandleWithRetry({
        publicClient,
        walletClient,
        handle: reqId,
        label: "unwrapRequestId",
        onAttempt: (a, max, err) =>
          onStatus(
            err
              ? `Relayer decrypt unwrap retry ${a}/${max} (${err})...`
              : `Requesting Zama KMS unwrap proof (${a}/${max})...`
          ),
      });
      await checkStep();
      onStatus("Review the quote unwrap in your wallet.");
      const hash = await walletClient.writeContract({
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "finalizeUnwrap",
        args: [reqId, clearValue, decryptionProof],
        account: acct,
        chain: walletClient.chain,
        gas: 1_500_000n,
      });
      return confirm(hash);
    }

    case "launch": {
      if (target === "flap") {
        onStatus("Checking the Flap launch with the final pool total...");
        const request = {
          address: launcher,
          abi: LAUNCHER_ABI,
          functionName: "launch",
          account: acct,
          chain: walletClient.chain,
          gas: 12_000_000n,
        } as const;
        await publicClient.simulateContract(request);
        onStatus("Review the Flap launch in your wallet.");
        return confirm(await walletClient.writeContract(request));
      }
      // OpenFour's Core only creates a token for a call its signer signed, so the page cannot launch without the signature.
      if (!openFour?.createArgs || !openFour.signature) {
        throw new Error("Enter the creation arguments and the Core signature first.");
      }
      onStatus("Checking the Core signature and full sale on the OpenFour fork...");
      const request = {
        address: launcher,
        abi: OPENFOUR_LAUNCHER_ABI,
        functionName: "launch",
        args: [openFour.createArgs, openFour.signature],
        account: acct,
        chain: walletClient.chain,
        gas: OPENFOUR_LAUNCH_GAS,
      } as const;
      await publicClient.simulateContract(request);
      onStatus("Review the OpenFour fork launch in your wallet.");
      const hash = await walletClient.writeContract(request);
      return confirm(hash);
    }
  }
}
