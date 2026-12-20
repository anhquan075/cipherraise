import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, zeroAddress, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import { ADAPTER_ABI, ERC20_ABI, LAUNCHER_ABI, shortHex, txUrl } from "../lib/contracts";
import { inspectLauncherStep, runAllPostDeadlineSteps, type OpenFourLaunchInput, type PostDeadlineInspection } from "../lib/post-deadline-steps";
import { RaiseDetails, RaiseStatus, type RaiseSnapshot } from "../components/RaiseStatus";
import { RaiseActions } from "../components/RaiseActions";
import { ContributeSteps } from "../components/ContributeSteps";
import { MyAmount } from "../components/MyAmount";
import { PrivacyMap } from "../components/PrivacyMap";
import { RaiseNextStep } from "../components/RaiseNextStep";
import { ClaimPanel } from "../components/ClaimPanel";
import { VaultPanel } from "../components/VaultPanel";
import { PayoutCheck } from "../components/PayoutCheck";
import { FlapLauncher } from "../components/FlapLauncher";
import { OpenFourLaunchPanel } from "../components/OpenFourLaunchPanel";
import { OpenFourLeftoverPanel } from "../components/OpenFourLeftoverPanel";
import { launcherKindFromVersion } from "../lib/launcher-kind";
import { classifyError, describeError } from "../lib/friendly-error";
import { LAUNCHER_BOUND_RELAYER_MAJOR, majorVersion } from "../lib/contract-version";
import { RaiseLoadError, RaiseLoadSkeleton, type RaiseLoadFailure } from "../components/RaiseLoadState";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { RaiseBlock } from "../components/RaiseBlock";
import { PrivacyFloor } from "../components/PrivacyFloor";
import { AuditorNote } from "../components/AuditorNote";
import { MotionSwap } from "../components/MotionSwap";
import { formatDuration } from "../lib/raise-form-validation";
import { waitForSuccess } from "../lib/wait-for-success";
import { usePageMeta } from "../lib/use-page-meta";

function hasTaxDividends(raise: RaiseSnapshot) {
  return raise.launcherKind === "flap" && raise.taxVault !== zeroAddress;
}

function ClaimGuide({ raise }: { raise: RaiseSnapshot }) {
  const { address } = useAccount();
  const [checked, setChecked] = useState(false);
  const proceeds = raise.launcherKind === "openfour" ? "Returned quote" : hasTaxDividends(raise) ? "Tax dividends" : null;
  return (
    <section className="raise-card claim-guide" data-testid="raise-next-step" aria-labelledby="claim-start">
      <h2 id="claim-start">Claim from this raise</h2>
      <ol>
        <li aria-current={!address ? "step" : undefined}>
          <strong>{address ? `Connected: ${shortHex(address)}` : "Use your contributing wallet"}</strong>
          <ConnectPrompt primary>Connect to check what you can claim.</ConnectPrompt>
        </li>
        <li aria-current={address && !checked ? "step" : undefined}>
          <strong>Check your contribution</strong>
          {address ? (
            <MyAmount raise={raise} onChecked={() => setChecked(true)} />
          ) : (
            <p className="meta-txt">Sign to read your credited amount in this browser.</p>
          )}
        </li>
        <li aria-current={checked ? "step" : undefined}>
          <strong>{proceeds ? "Choose what to claim" : "Claim your share"}</strong>
          <div className="claim-guide__links">
            <a className="accent-link" href="#claim-share">Token share</a>
            {proceeds && <a className="accent-link" href="#claim-proceeds">{proceeds}</a>}
          </div>
        </li>
      </ol>
    </section>
  );
}

export function Raise() {
  const { address: paramAddr } = useParams<{ address: string }>();
  const { address: userAddr } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [raise, setRaise] = useState<RaiseSnapshot | null>(null);
  usePageMeta(raise ? `${raise.name} (${raise.symbol})` : "Raise", "Check funding, launch status and claims on BSC Testnet.");
  const [stepInfo, setStepInfo] = useState<PostDeadlineInspection | null>(null);
  const [tab, setTab] = useState<"workbench" | "flap">("workbench");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [refundHash, setRefundHash] = useState<string | null>(null);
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
      // The version tells the Flap launcher from the OpenFour variant, which has no pool, tax vault or vault factory.
      const launcherVersion = await publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "version" });
      const kind = launcherKindFromVersion(launcherVersion);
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
        kind === "openfour" ? Promise.resolve(zeroAddress) : publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "launchedPool" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "shareToken" }),
        kind === "openfour" ? Promise.resolve(zeroAddress) : publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "taxVault" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
        kind === "openfour" ? Promise.resolve(zeroAddress) : publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vaultFactory" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "auditor" }),
      ]);

      // Only launchers from v3 have a creator share. Older ones are shown as having none, decided by the version
      // they report, so a failed read on a current raise is an error and never "no creator share".
      const hasCreatorShare = kind === "openfour" || majorVersion(launcherVersion) >= LAUNCHER_BOUND_RELAYER_MAJOR;
      const [creatorBps, vestingDuration, vestingWallet] = hasCreatorShare
        ? await Promise.all([
            publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "creatorBps" }),
            publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vestingDuration" }),
            publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vestingWallet" }),
          ])
        : ([0, 0, zeroAddress] as const);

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
      const info = await inspectLauncherStep(publicClient, addr, kind).catch(() => null);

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
        totalFinalized: Number(state) >= 3 || (Number(state) === 2 && (revealedTotal > 0n || (info?.state === 2 && !!info.finalizedAt))),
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
        launcherVersion,
        creatorBps,
        vestingDuration,
        vestingWallet,
        vaultFactory,
        launcherKind: kind,
      });
      setStepInfo(info?.state === Number(state) ? info : null);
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

  if (!raise || raise.address.toLowerCase() !== paramAddr?.toLowerCase()) {
    return <RaiseLoadSkeleton stage={loadStage} address={paramAddr} />;
  }

  const handleCloseAndLaunch = async (openFour?: OpenFourLaunchInput) => {
    if (!publicClient || !walletClient) return;
    setBusy(true);
    try {
      const last = await runAllPostDeadlineSteps({
        publicClient,
        walletClient,
        launcher: raise.address,
        target: raise.launcherKind,
        openFour,
        onStatus: (msg, hash) => {
          setStatus(msg);
          if (hash) setLastHash(hash);
        },
      });
      setStatus(last.detail);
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
      await waitForSuccess(publicClient, hash);
      setRefundHash(hash);
      setStatus("Refund transaction confirmed. Check your balance change to verify the amount.");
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
      await waitForSuccess(publicClient, hash);
      setStatus(`${fn}() completed; raise moved to Refunding.`);
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, `${fn} failed`));
    } finally {
      setBusy(false);
    }
  };

  const claimable = raise.state === 4 && raise.shareToken !== zeroAddress;
  const showClaims = claimable && (tab === "workbench" || raise.launcherKind === "openfour");

  const actions = (
    <>
      <ConnectPrompt>
        {raise.state === 2 ? "Use the wallet you contributed with to claim a refund."
          : raise.state === 0 && stepInfo?.nextAction !== "close" ? "Connect before entering your contribution."
          : "Connect to use the controls for this raise."}
      </ConnectPrompt>
      <RaiseActions
        state={raise.state}
        stepInfo={stepInfo}
        busy={busy}
        connected={Boolean(userAddr)}
        onRefund={handleRefund}
        onCloseAndLaunch={() => void handleCloseAndLaunch()}
        onEscapeHatch={handleEscapeHatch}
      />
      {raise.launcherKind === "openfour" && raise.state === 3 && stepInfo?.nextAction === "launch" && (
        <OpenFourLaunchPanel
          launcher={raise.address}
          busy={busy}
          connected={Boolean(userAddr)}
          onLaunch={(input) => void handleCloseAndLaunch(input)}
        />
      )}
    </>
  );

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        {raise.launcherKind === "openfour" && (
          <p className="meta-txt" data-testid="openfour-raise-note">
            <strong>Four.meme testnet fork.</strong> The CipherRaise deployer signs for our own fork of OpenFour.
            No pool at launch or tax vault. Deposits are encrypted; addresses, timing and the final total are public.
          </p>
        )}
        <div className="seg-group raise-tabs" role="tablist" aria-label="Raise view switcher" hidden={raise.launcherKind === "openfour"}>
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

        <div className="raise-layout">
          <div className="raise-summary">
            <RaiseStatus data={raise} />
          </div>

          <aside className="raise-rail" aria-label="Your next step">
            {showClaims ? (
              <ClaimGuide key={`${raise.address}:${userAddr}`} raise={raise} />
            ) : (
              <>
                <RaiseNextStep data={raise} step={stepInfo}>
                  {actions}
                  {(raise.state === 1 || raise.state === 3) && (
                    <button type="button" className="btn btn--secondary btn--sm" disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try { await loadRaise(); } finally { setBusy(false); }
                      }}>Refresh recovery status</button>
                  )}
                </RaiseNextStep>
                {userAddr && (
                  <RaiseBlock title="Your balances" privacy="locked">
                    <MyAmount key={`${raise.address}:${userAddr}:${refundHash}`} raise={raise} />
                    {raise.state === 2 && <PayoutCheck raise={raise} kind="refund" lastHash={refundHash} />}
                  </RaiseBlock>
                )}
              </>
            )}
          </aside>

          <div className="raise-body">
            <MotionSwap swapKey={tab}>
            {tab === "flap" && raise.launcherKind === "flap" ? (
              <FlapLauncher raise={raise} />
            ) : (
              <div className="stack-lg">
                <div className="raise-deck">
                  {raise.state === 0 && (
                    <RaiseBlock title="Contribute" privacy="locked" wide>
                      <AuditorNote auditor={raise.auditor} launcher={raise.address} />
                      {raise.creatorBps > 0 && (
                        <p className="meta-txt" data-testid="tranche-notice">
                          Creator share: {raise.creatorBps / 100}% of distributed supply (public, vests over{" "}
                          {formatDuration(raise.vestingDuration)}).
                        </p>
                      )}
                      <ContributeSteps raise={raise} onSuccess={() => void loadRaise()} />
                    </RaiseBlock>
                  )}

                  {claimable && (
                    <>
                      <RaiseBlock id="claim-share" title="Token share" privacy="locked">
                        <ClaimPanel raise={raise} onClaimed={() => void loadRaise()} />
                      </RaiseBlock>
                      {raise.launcherKind === "openfour" && (
                        <RaiseBlock id="claim-proceeds" title="Returned quote" privacy="locked">
                          <OpenFourLeftoverPanel launcher={raise.address} quoteSymbol={raise.quoteSymbol} />
                        </RaiseBlock>
                      )}
                      {hasTaxDividends(raise) && (
                        <RaiseBlock id="claim-proceeds" title="Tax dividends">
                          <VaultPanel raise={raise} />
                        </RaiseBlock>
                      )}
                    </>
                  )}
                </div>

                <PrivacyMap data={raise} />
                <div className="raise-context">
                  <RaiseBlock title="What an observer can infer" plain>
                    <PrivacyFloor state={raise.state} contributorCount={raise.contributorCount} />
                  </RaiseBlock>
                  <RaiseDetails data={raise} />
                </div>
              </div>
            )}
            </MotionSwap>
          </div>
        </div>
      </div>
    </div>
  );
}
