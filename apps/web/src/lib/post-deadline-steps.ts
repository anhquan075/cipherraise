import type { Address, Hex, PublicClient, WalletClient } from "viem";
import { ADAPTER_ABI, CQUOTE_ABI, ERC20_ABI, LAUNCHER_ABI } from "./contracts";
import type { LauncherKind } from "./launcher-kind";
import { OPENFOUR_LAUNCHER_ABI, OPENFOUR_LAUNCH_GAS } from "./openfour";
import { decryptPublicHandleWithRetry } from "./zama";
import { waitForSuccess } from "./wait-for-success";
import { recoveryWindow } from "./recovery";

export type PostDeadlineActionKind =
  | "wait-deadline"
  | "close"
  | "finalize"
  | "finalize-unwrap"
  | "launch"
  | "abort-launch"
  | "abort-close"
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
      detail: "Deadline reached. Ready to close and mark totalRaised publicly decryptable.",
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
    const [adapter, revealedTotal] = await Promise.all([
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "quoteAdapter" }),
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
    ]);
    const [underlying, rate] = await Promise.all([
      publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
      publicClient.readContract({ address: adapter, abi: ADAPTER_ABI, functionName: "rate" }),
    ]);
    const neededWei = BigInt(revealedTotal) * rate;
    const underlyingBal = await publicClient.readContract({
      address: underlying,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [launcher],
    });
    const { abortAt, available: canAbortLaunch } = recoveryWindow(finalizedAt, abortDelay, now, underlyingBal >= neededWei);
    if (underlyingBal < neededWei) {
      return {
        state,
        nextAction: "finalize-unwrap",
        abortAt,
        secondsToDeadline: 0,
        canAbortStalledClose: false,
        canAbortLaunch: false,
        detail: "Waiting for cQUOTE unwrap proof from Zama KMS relayer.",
      };
    }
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

export async function runAllPostDeadlineSteps(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  launcher: Address;
  onStatus: (msg: string, hash?: Hex) => void;
  /** Which launcher this is. Flap by default; OpenFour changes only the launch step. */
  target?: LauncherKind;
  openFour?: OpenFourLaunchInput;
}) {
  const { publicClient, walletClient, launcher, onStatus, target = "flap", openFour } = params;
  const acct = walletClient.account;
  if (!acct) throw new Error("Connect BSC Testnet wallet first");

  for (let pass = 0; pass < 6; pass++) {
    const info = await inspectLauncherStep(publicClient, launcher, target);
    onStatus(info.detail);

    if (info.nextAction === "done" || info.nextAction === "wait-deadline") {
      return info;
    }

    if (info.nextAction === "close") {
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "close",
        account: acct,
        chain: walletClient.chain,
        gas: 1_200_000n,
      });
      onStatus("Submitted close(); waiting for confirmation...", hash);
      await waitForSuccess(publicClient, hash);
      continue;
    }

    if (info.nextAction === "finalize") {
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
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: LAUNCHER_ABI,
        functionName: "finalize",
        args: [clearValue, decryptionProof],
        account: acct,
        chain: walletClient.chain,
        gas: 2_200_000n,
      });
      onStatus(`Submitted finalize(${clearValue}); waiting for confirmation...`, hash);
      await waitForSuccess(publicClient, hash);
      continue;
    }

    if (info.nextAction === "finalize-unwrap") {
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
      const hash = await walletClient.writeContract({
        address: cQuote,
        abi: CQUOTE_ABI,
        functionName: "finalizeUnwrap",
        args: [reqId, clearValue, decryptionProof],
        account: acct,
        chain: walletClient.chain,
        gas: 1_500_000n,
      });
      onStatus("Submitted finalizeUnwrap(); waiting for quote arrival...", hash);
      await waitForSuccess(publicClient, hash);
      continue;
    }

    if (info.nextAction === "launch" && target === "openfour") {
      // OpenFour's Core only creates a token for a call its signer signed, so the page cannot launch without the signature.
      if (!openFour?.createArgs || !openFour.signature) {
        return {
          ...info,
          detail: "The quote is in the launcher. Launching needs the createToken arguments and the Core signer's signature: paste them below.",
        };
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
      onStatus("Launching: creating the token on the OpenFour fork and buying with the whole total...", hash);
      await waitForSuccess(publicClient, hash);
      return inspectLauncherStep(publicClient, launcher, target);
    }

    if (info.nextAction === "launch") {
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
      const hash = await walletClient.writeContract(request);
      onStatus("Launching 0x7777 token + PancakeSwap V2 pool + CrowdTaxVault...", hash);
      await waitForSuccess(publicClient, hash);
      return inspectLauncherStep(publicClient, launcher, target);
    }
  }
  return inspectLauncherStep(publicClient, launcher, target);
}
