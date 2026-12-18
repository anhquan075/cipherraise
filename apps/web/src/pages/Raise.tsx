import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, zeroAddress, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import { ADAPTER_ABI, ERC20_ABI, LAUNCHER_ABI, shortHex, txUrl } from "../lib/contracts";
import { inspectLauncherStep, runAllPostDeadlineSteps, type PostDeadlineInspection } from "../lib/post-deadline-steps";
import { RaiseDetails, RaiseStatus, type RaiseSnapshot } from "../components/RaiseStatus";
import { RaiseActions } from "../components/RaiseActions";
import { ContributeSteps } from "../components/ContributeSteps";
import { MyAmount } from "../components/MyAmount";
import { ClaimPanel } from "../components/ClaimPanel";
import { VaultPanel } from "../components/VaultPanel";
import { FlapLauncher } from "../components/FlapLauncher";
import { VaultPrism3D, type VaultStage } from "../components/VaultPrism3D";
import { classifyError, describeError } from "../lib/friendly-error";
import { RaiseLoadError, RaiseLoadSkeleton, type RaiseLoadFailure } from "../components/RaiseLoadState";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { RaiseBlock } from "../components/RaiseBlock";
import { PrivacyFloor } from "../components/PrivacyFloor";
import { AuditorNote } from "../components/AuditorNote";

export function Raise() {
  const { address: paramAddr } = useParams<{ address: string }>();
  const { address: userAddr } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [raise, setRaise] = useState<RaiseSnapshot | null>(null);
  const [stepInfo, setStepInfo] = useState<PostDeadlineInspection | null>(null);
  const [prismOverride, setPrismOverride] = useState<VaultStage | null>(null);
  const [tab, setTab] = useState<"workbench" | "flap">("workbench");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<RaiseLoadFailure | null>(null);
  const [loadStage, setLoadStage] = useState(0);

  const loadRaise = useCallback(async () => {
    if (!publicClient || !paramAddr || !isAddress(paramAddr)) {
      setLoadError({ kind: "invalid", message: "Invalid launcher address" });
      return;
    }
    setLoadError(null);
    setLoadStage(0);
    const addr = paramAddr as Address;
    try {
      const [
        name,
        symbol,
        meta,
        state,
        saleDeadline,
        minRaise,
        hardCap,
        walletCap,
        contributorCount,
        revealedTotal,
        creator,
        quoteAdapter,
        cQuote,
        launchedToken,
        launchedPool,
        shareToken,
        taxVault,
        reservedUnits,
        vaultFactory,
        auditor,
      ] = await Promise.all([
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "name" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "symbol" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "meta" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "state" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "saleDeadline" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "minRaise" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "hardCap" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "walletCap" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "contributorCount" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "revealedTotal" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "creator" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "quoteAdapter" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "cQuote" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "launchedPool" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "shareToken" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "taxVault" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vaultFactory" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "auditor" }),
      ]);

      setLoadStage(1);
      const [underlyingToken, isNativeQuote] = await Promise.all([
        publicClient.readContract({ address: quoteAdapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
        publicClient.readContract({ address: quoteAdapter, abi: ADAPTER_ABI, functionName: "isNative" }),
      ]);

      const quoteSymbol = isNativeQuote
        ? "BNB"
        : await publicClient.readContract({ address: underlyingToken, abi: ERC20_ABI, functionName: "symbol" });

      // The next-step check is not needed to show the raise, so a failure here only leaves the action buttons off.
      setLoadStage(2);
      const info = await inspectLauncherStep(publicClient, addr).catch(() => null);

      setRaise({
        address: addr,
        name,
        symbol,
        meta,
        state: Number(state),
        saleDeadline,
        minRaise,
        hardCap,
        walletCap,
        contributorCount,
        revealedTotal,
        creator,
        auditor,
        cQuote,
        underlyingToken,
        quoteSymbol,
        isNativeQuote,
        launchedToken,
        launchedPool,
        shareToken,
        taxVault,
        reservedUnits,
        vaultFactory,
      });
      setStepInfo(info);
    } catch (err) {
      const kind = classifyError(err);
      setLoadError({
        kind: kind === "not-contract" || kind === "network" ? kind : "other",
        message: describeError(err, "Could not read this launcher from BSC Testnet"),
      });
    }
  }, [publicClient, paramAddr]);

  useEffect(() => {
    void loadRaise();
  }, [loadRaise]);

  if (loadError) {
    return <RaiseLoadError failure={loadError} address={paramAddr} onRetry={() => void loadRaise()} />;
  }

  if (!raise) {
    return <RaiseLoadSkeleton stage={loadStage} address={paramAddr} />;
  }

  const derivedPrismStage: VaultStage =
    prismOverride ??
    (raise.state === 4
      ? "launched"
      : raise.state === 3 || raise.state === 1
        ? "revealed"
        : raise.contributorCount > 0n
          ? "sealed"
          : "idle");

  const handleCloseAndLaunch = async () => {
    if (!publicClient || !walletClient) return;
    setBusy(true);
    try {
      await runAllPostDeadlineSteps({
        publicClient,
        walletClient,
        launcher: raise.address,
        onStatus: (msg, hash) => {
          setStatus(msg);
          if (hash) setLastHash(hash);
        },
      });
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, "Post-deadline step failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async () => {
    if (!publicClient || !walletClient || !userAddr) return;
    setBusy(true);
    setStatus("Claiming confidential refund...");
    try {
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: "refund",
        account: userAddr,
        chain: bscTestnet,
        gas: 2_500_000n,
      });
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus("Confidential quote refund transferred back to your cQUOTE balance.");
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, "Refund failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleEscapeHatch = async (fn: "abortLaunch" | "abortStalledClose") => {
    if (!publicClient || !walletClient || !userAddr) return;
    setBusy(true);
    try {
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: fn,
        account: userAddr,
        chain: bscTestnet,
        gas: 2_000_000n,
      });
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus(`${fn}() completed; raise moved to Refunding.`);
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, `${fn} failed`));
    } finally {
      setBusy(false);
    }
  };

  const claimable = raise.state === 4 && raise.shareToken !== zeroAddress;

  const actions = (
    <>
      <RaiseActions
        state={raise.state}
        stepInfo={stepInfo}
        busy={busy}
        connected={Boolean(userAddr)}
        onRefund={handleRefund}
        onCloseAndLaunch={handleCloseAndLaunch}
        onEscapeHatch={handleEscapeHatch}
      />
      <ConnectPrompt>Connect a BSC Testnet wallet to contribute, claim or see your side.</ConnectPrompt>
    </>
  );

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <div className="seg-group" role="tablist" aria-label="Raise view switcher">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "workbench"}
            className="seg-btn"
            onClick={() => setTab("workbench")}
          >
            Raise
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "flap"}
            className="seg-btn"
            onClick={() => setTab("flap")}
          >
            Flap launcher card
          </button>
        </div>

        {status && (
          <div className="notice-band stack-xs">
            <p className="meta-txt" role="status">{status}</p>
            {lastHash && (
              <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="accent-link meta-txt raise-mono">
                View transaction {shortHex(lastHash)}
              </a>
            )}
          </div>
        )}

        <RaiseStatus data={raise} actions={actions} aside={<VaultPrism3D stage={derivedPrismStage} />} />

        {tab === "flap" ? (
          <FlapLauncher raise={raise} />
        ) : (
          <>
            <div className="raise-deck">
              {raise.state === 0 && (
                <RaiseBlock title="Contribute" wide>
                  <AuditorNote auditor={raise.auditor} launcher={raise.address} />
                  <ContributeSteps raise={raise} onSuccess={() => void loadRaise()} onStageChange={setPrismOverride} />
                </RaiseBlock>
              )}

              {claimable && (
                <>
                  <RaiseBlock title="Your share">
                    <ClaimPanel raise={raise} onClaimed={() => void loadRaise()} />
                  </RaiseBlock>
                  <RaiseBlock title="Tax dividends">
                    <VaultPanel taxVault={raise.taxVault} quoteSymbol={raise.quoteSymbol} />
                  </RaiseBlock>
                </>
              )}

              <RaiseBlock title="Your side">
                <MyAmount raise={raise} />
              </RaiseBlock>
            </div>

            <div className="raise-context">
              <RaiseBlock title="What an observer can infer" plain>
                <PrivacyFloor state={raise.state} contributorCount={raise.contributorCount} />
              </RaiseBlock>
              <RaiseDetails data={raise} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
