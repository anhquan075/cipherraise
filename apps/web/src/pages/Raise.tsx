import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, Eye, Lock, Puzzle, Signature, Wallet } from "lucide-react";
import { FactStrip } from "../components/FactStrip";
import { dividendDemo, flapDemo, flapTokenUrl } from "../lib/flap-demo";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, zeroAddress, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import { Hint, ActionBlock, HintButton } from "../components/HintButton";
import { ADAPTER_ABI, ERC20_ABI, LAUNCHER_ABI, PRICE_LAUNCHER_ABI, PRIVATE_WHITELIST_ABI, shortHex, txUrl } from "../lib/contracts";
import { inspectLauncherStep, runPostDeadlineStep, type OpenFourLaunchInput, type PostDeadlineInspection } from "../lib/post-deadline-steps";
import { RaiseDetails, RaiseStatus, type RaiseSnapshot } from "../components/RaiseStatus";
import { RaiseActions } from "../components/RaiseActions";
import { RaiseTimeline } from "../components/RaiseTimeline";
import { ContributeSteps } from "../components/ContributeSteps";
import { MyAmount } from "../components/MyAmount";
import { ShareAmount } from "../components/ShareAmount";
import { PrivacyMap } from "../components/PrivacyMap";
import { RaiseNextStep } from "../components/RaiseNextStep";
import { ClaimPanel } from "../components/ClaimPanel";
import { VaultPanel } from "../components/VaultPanel";
import { PayoutCheck } from "../components/PayoutCheck";
import { FlapLauncher } from "../components/FlapLauncher";
import { OpenFourLaunchPanel } from "../components/OpenFourLaunchPanel";
import { OpenFourLeftoverPanel } from "../components/OpenFourLeftoverPanel";
import { launcherKindFromVersion } from "../lib/launcher-kind";
import { forkPoolOf } from "../lib/fork-pool";
import { ForkTokenLinks } from "../components/ForkTokenLinks";
import { OPENFOUR_LAUNCHER_ABI, launchPreset, templateIssue } from "../lib/openfour";
import { classifyError, describeError } from "../lib/friendly-error";
import { hasSealedClose, hasSignedClaims } from "../lib/contract-version";
import { hasPriceLimits } from "../lib/price-limit";
import { RaiseLoadError, RaiseLoadSkeleton, type RaiseLoadFailure } from "../components/RaiseLoadState";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { GuestGuide } from "../components/GuestGuide";
import { GUEST_RAISE_ABI, guestContractOf } from "../lib/guest-raise";
import { AutoFinish } from "../components/AutoFinish";
import { RaiseBlock } from "../components/RaiseBlock";
import { PrivateList } from "../components/PrivateList";
import { PrivacyFloor } from "../components/PrivacyFloor";
import { AuditorNote } from "../components/AuditorNote";
import { MotionSwap } from "../components/MotionSwap";
import { TokenSplit } from "../components/TokenSplit";
import { actionLabels, getReceipts, receiptKey, subscribeReceipts, waitForRaiseTx, type RaiseReceipt } from "../lib/raise-receipts";
import { usePageMeta } from "../lib/use-page-meta";
import { UNKNOWN_FACTORY, findRaiseFactory, raiseProvenanceProblem } from "../lib/raise-provenance";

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
          <ConnectPrompt primary>BSC Testnet · Chain 97</ConnectPrompt>
        </li>
        <li aria-current={address && !checked ? "step" : undefined}>
          <strong>Check your contribution</strong>
          {address ? (
            <>
              <MyAmount raise={raise} onChecked={() => setChecked(true)} />
              <ShareAmount raise={raise} owner={address} />
            </>
          ) : (
            <span className="row-wrap meta-txt"><Signature size={16} aria-hidden="true" />Sign to read in this browser</span>
          )}
        </li>
        <li aria-current={checked ? "step" : undefined}>
          <strong>{proceeds ? "Choose what to claim" : "Claim your share"}</strong>
          <div className="claim-guide__links">
            <a className="accent-link" href="#claim-share">{raise.priced ? "Tokens or money back" : "Token share"} <ArrowDown size={14} aria-hidden="true" /></a>
            {proceeds && <a className="accent-link" href="#claim-proceeds">{proceeds} <ArrowDown size={14} aria-hidden="true" /></a>}
          </div>
        </li>
      </ol>
    </section>
  );
}

export function Raise() {
  const { address: paramAddr } = useParams<{ address: string }>();
  const { address: userAddr } = useAccount();
  return <RaiseWorkbench key={`${paramAddr}:${userAddr}`} paramAddr={paramAddr} userAddr={userAddr} />;
}

function RaiseWorkbench({ paramAddr, userAddr }: { paramAddr?: string; userAddr?: Address }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const { chainId } = useAccount();
  const wrongNetwork = !!userAddr && chainId !== bscTestnet.id;
  const key = receiptKey(paramAddr ?? "", userAddr ?? "");
  const receipts = useSyncExternalStore(subscribeReceipts, () => getReceipts(key));
  const pending = receipts.some(entry => entry.status === "pending");

  const [raise, setRaise] = useState<RaiseSnapshot | null>(null);
  usePageMeta(raise ? `${raise.name} (${raise.symbol})` : "Raise", "Check funding, launch status and claims on BSC Testnet.");
  const [stepInfo, setStepInfo] = useState<PostDeadlineInspection | null>(null);
  const [tab, setTab] = useState<"workbench" | "flap">("workbench");
  const [status, setStatus] = useState("");
  const refundHash = receipts.find(tx => tx.action === "refund" && tx.status === "confirmed")?.hash ?? null;
  const [refunded, setRefunded] = useState(false);
  const revision = useRef(0);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<RaiseLoadFailure | null>(null);
  const [loadStage, setLoadStage] = useState(0);

  /** `quiet` keeps the page as it is when a read in the background fails. */
  const loadRaise = useCallback(async ({ quiet = false } = {}) => {
    const request = ++revision.current;
    if (!publicClient || !paramAddr || !isAddress(paramAddr)) {
      setLoadError({ kind: "invalid", message: "Invalid launcher address" });
      return;
    }
    setLoadError(null);
    setLoadStage(0);
    const addr = paramAddr as Address;
    try {
      // Batch the fields shared by every launcher with the version lookup and the factory check.
      const [[
        launcherVersion,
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
        shareToken,
        reservedUnits,
        auditor,
      ], factory] = await Promise.all([Promise.all([
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "version" }),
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
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "shareToken" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "reservedUnits" }),
        publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "auditor" }),
      ]), findRaiseFactory(publicClient, addr)]);
      // Stop before the adapter reads, which a contract no factory made may not answer.
      if (!factory) {
        if (request === revision.current) setLoadError({ kind: "untrusted", message: UNKNOWN_FACTORY });
        return;
      }

      setLoadStage(1);
      const kind = launcherKindFromVersion(launcherVersion);
      // Only older Flap launchers lack creator shares. A failed read must not imply zero.
      const hasCreatorShare = kind === "openfour" || hasSignedClaims(launcherVersion);
      const priced = hasPriceLimits(launcherVersion);
      // Launched raises have no remaining settlement actions. Otherwise overlap the check with quote reads.
      const inspection = Number(state) === 4 ? null : inspectLauncherStep(publicClient, addr, kind, priced).catch(() => null);
      const [
        underlyingToken, isNativeQuote, launchedPool, taxVault, vaultFactory,
        creatorBps, vestingDuration, vestingWallet, openFourParamsHash, crowdFailed, minContributors, minCountedUnit, clearingLevel,
      ] = await Promise.all([
        publicClient.readContract({ address: quoteAdapter, abi: ADAPTER_ABI, functionName: "underlyingToken" }),
        publicClient.readContract({ address: quoteAdapter, abi: ADAPTER_ABI, functionName: "isNative" }),
        kind === "flap" ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "launchedPool" })
          : launchedToken === zeroAddress ? zeroAddress
          // The fork's launcher does not store its pool. A failed lookup only leaves the link out.
          : forkPoolOf(publicClient, launchedToken).then((pool) => pool ?? zeroAddress).catch(() => zeroAddress),
        kind === "openfour" ? zeroAddress : publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "taxVault" }),
        kind === "openfour" ? zeroAddress : publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vaultFactory" }),
        hasCreatorShare ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "creatorBps" }) : 0,
        hasCreatorShare ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vestingDuration" }) : 0,
        hasCreatorShare ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "vestingWallet" }) : zeroAddress,
        kind === "openfour"
          ? publicClient.readContract({ address: addr, abi: OPENFOUR_LAUNCHER_ABI, functionName: "paramsHash" }).catch(() => undefined)
          : undefined,
        Number(state) === 2 && !hasSealedClose(launcherVersion)
          ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "crowdFailed" }).catch(() => false)
          : false,
        // Only an open raise uses these, and launchers before v3.2.0 / openfour-v1.4.0 do not have them.
        Number(state) === 0
          ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "minContributors" }).catch(() => 0) : 0,
        Number(state) === 0
          ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "minCountedUnit" }).catch(() => 0n) : 0n,
        priced ? publicClient.readContract({ address: addr, abi: PRICE_LAUNCHER_ABI, functionName: "clearingLevel" }) : 0,
      ]);

      // Every address the write panels send funds to comes from these reads, so only a known setup gets them.
      const problem = raiseProvenanceProblem(factory, { kind, quoteAdapter, cQuote, underlyingToken, isNative: isNativeQuote });
      if (problem) {
        if (request === revision.current) setLoadError({ kind: "untrusted", message: problem });
        return;
      }

      const guestContract = guestContractOf(creator);
      const list = factory.whitelist && { address: factory.whitelist, abi: PRIVATE_WHITELIST_ABI } as const;
      const [quoteSymbol, alreadyRefunded, guest, listRoot, admitted] = await Promise.all([
        isNativeQuote ? "BNB" : publicClient.readContract({ address: underlyingToken, abi: ERC20_ABI, functionName: "symbol" }),
        Number(state) === 2 && userAddr
          ? publicClient.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "refunded", args: [userAddr] })
          : false,
        guestContract
          ? publicClient.readContract({ address: guestContract.address, abi: GUEST_RAISE_ABI, functionName: "guestOf", args: [addr] })
          : undefined,
        list && publicClient.readContract({ ...list, functionName: "rootOf", args: [addr] }),
        list && userAddr ? publicClient.readContract({ ...list, functionName: "isAdmitted", args: [addr, userAddr] }) : false,
      ]);

      if (inspection) setLoadStage(2);
      const info = await inspection;
      const sealsFailures = hasSealedClose(launcherVersion);
      const finalized = info?.state === 2 && !!info.finalizedAt;
      const totalSealed = Number(state) === 2 && revealedTotal === 0n && (crowdFailed || (sealsFailures && finalized));
      if (request !== revision.current) return;
      setRefunded(alreadyRefunded);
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
        totalFinalized: Number(state) === 3 || Number(state) === 4 || (Number(state) === 2 && !totalSealed && (revealedTotal > 0n || finalized)),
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
        crowdFailed,
        sealsFailures,
        totalSealed,
        minContributors,
        minCountedUnit,
        openFourParamsHash,
        creatorBps,
        vestingDuration,
        vestingWallet,
        vaultFactory,
        launcherKind: kind,
        priced,
        clearingLevel,
        list: listRoot === undefined ? undefined : { root: listRoot, admitted },
        guest,
        guestContract,
      });
      setStepInfo(info?.state === Number(state) ? info : null);
    } catch (err) {
      if (request !== revision.current || quiet) return;
      const kind = classifyError(err);
      setLoadError({
        kind: kind === "not-contract" || kind === "network" ? kind : "other",
        message: describeError(err, "Could not read this launcher from BSC Testnet"),
      });
    }
  }, [publicClient, paramAddr, userAddr]);

  useEffect(() => {
    void loadRaise();
  }, [loadRaise]);

  const recheck = useCallback(async (entry: RaiseReceipt) => {
    if (!publicClient || !userAddr || !paramAddr || !isAddress(paramAddr)) return;
    try {
      await waitForRaiseTx(publicClient, paramAddr, userAddr, entry.action, entry.hash);
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the transaction"));
    }
  }, [publicClient, userAddr, paramAddr, loadRaise]);

  useEffect(() => {
    for (const entry of getReceipts(key)) {
      if (entry.status === "pending") void recheck(entry);
    }
  }, [key, recheck]);

  // Once the sale is over our keeper settles the raise. The page follows it, so nobody has to refresh. A read taken while
  // the raise changes state has no next step, and the page keeps following then too.
  const following = !!raise && raise.state !== 2 && raise.state !== 4;
  const untilDeadline = stepInfo?.nextAction === "wait-deadline" ? (stepInfo.secondsToDeadline + 1) * 1000 : 0;
  const late = !!raise && Date.now() / 1000 - Number(raise.saleDeadline) > 900;
  useEffect(() => {
    if (!following || busy) return;
    let timer = 0;
    let stopped = false;
    // Each read starts after the last one ends, because a new read discards one still under way.
    const read = async () => {
      if (!document.hidden) await loadRaise({ quiet: true });
      if (!stopped) wait(late ? 30_000 : 5_000);
    };
    const wait = (ms: number) => { timer = window.setTimeout(() => void read(), Math.min(2_147_483_647, ms)); };
    wait(untilDeadline || (late ? 30_000 : 5_000));
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [following, untilDeadline, late, busy, loadRaise]);

  if (loadError) {
    return <>
      <RaiseLoadError failure={loadError} address={paramAddr} onRetry={() => void loadRaise()} />
      {receipts.length > 0 && <section className="container stack-sm" aria-label="Saved transactions">
        <h2>Saved in this tab</h2>
        {receipts.map(tx => <p key={tx.hash}>
          {actionLabels[tx.action]} · {tx.status} · {tx.status === "confirmed"
            ? <a className="accent-link" href={txUrl(tx.hash)} target="_blank" rel="noreferrer">{shortHex(tx.hash)}</a>
            : shortHex(tx.hash)}
        </p>)}
      </section>}
    </>;
  }

  if (!raise || raise.address.toLowerCase() !== paramAddr?.toLowerCase()) {
    return <RaiseLoadSkeleton stage={loadStage} address={paramAddr} />;
  }

  const checkTemplate = raise.launcherKind === "openfour" && (raise.state === 0 || raise.state === 3);
  const issue = checkTemplate ? templateIssue(raise.launcherVersion, raise.address, raise.openFourParamsHash) : null;
  const ownModules = !!raise.openFourParamsHash && launchPreset(raise.address, raise.openFourParamsHash) === "cipherraise";

  const handleStep = async (openFour?: OpenFourLaunchInput) => {
    if (!publicClient || !walletClient || !stepInfo || busy || pending || wrongNetwork) return;
    if (stepInfo.nextAction === "launch" && issue) return;
    setBusy(true);
    setStatus("Checking the latest step on BSC Testnet...");
    try {
      await runPostDeadlineStep({
        publicClient,
        walletClient,
        expected: stepInfo.nextAction,
        launcher: raise.address,
        target: raise.launcherKind,
        priced: raise.priced,
        openFour,
        onStatus: setStatus,
      });
      setStatus(stepInfo.nextAction === "launch"
        ? raise.launcherKind === "openfour" ? "Token launched on the OpenFour fork." : "Token launched on Flap Portal."
        : "Transaction confirmed. Review the next step before signing.");
    } catch (err) {
      setStatus(describeError(err, "Post-deadline step failed"));
    } finally {
      await loadRaise();
      setBusy(false);
    }
  };

  const handleRefund = async () => {
    if (!publicClient || !walletClient || !userAddr || busy || pending || refunded || wrongNetwork) return;
    setBusy(true);
    setStatus("Claiming confidential refund...");
    try {
      const request = {
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: "refund",
        account: userAddr,
        chain: bscTestnet,
        gas: 2_500_000n,
      } as const;
      await publicClient.simulateContract(request);
      const hash = await walletClient.writeContract(request);
      await waitForRaiseTx(publicClient, raise.address, userAddr, "refund", hash);
      setRefunded(true);
      setStatus("Refund transaction confirmed. Check your balance change to verify the amount.");
      await loadRaise();
    } catch (err) {
      setStatus(describeError(err, "Refund failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleEscapeHatch = async (fn: "abortLaunch" | "abortStalledClose") => {
    if (!publicClient || !walletClient || !userAddr || busy || pending || wrongNetwork) return;
    setBusy(true);
    setStatus("Review the cancellation in your wallet.");
    try {
      const request = {
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: fn,
        account: userAddr,
        chain: bscTestnet,
        gas: 2_000_000n,
      } as const;
      await publicClient.simulateContract(request);
      const hash = await walletClient.writeContract(request);
      await waitForRaiseTx(publicClient, raise.address, userAddr, fn, hash);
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

  const blocked = wrongNetwork ? "Switch your wallet to BSC Testnet (chain 97)."
    : pending ? "Wait for the pending transaction to confirm. Check its status in Raise workflow."
    : busy && "Wait for the current raise step to finish.";
  const actions = (
    <ActionBlock.Provider value={blocked}>
      {!(issue && stepInfo?.nextAction === "wait-deadline") && <ConnectPrompt primary={stepInfo?.nextAction === "wait-deadline"}>
        {raise.state === 2 ? "Use the wallet you contributed with to claim a refund."
          : raise.state === 0 && stepInfo?.nextAction !== "close" ? "Connect before entering your contribution."
          : "Connect to use the controls for this raise."}
      </ConnectPrompt>}
      <RaiseActions
        state={raise.state}
        stepInfo={stepInfo}
        busy={busy || pending}
        connected={Boolean(walletClient) && !wrongNetwork}
        refunded={refunded}
        openFour={raise.launcherKind === "openfour"}
        priced={raise.priced}
        onRefund={handleRefund}
        onStep={() => void handleStep()}
        onEscapeHatch={handleEscapeHatch}
      />
      {raise.launcherKind === "openfour" && raise.state === 3 && stepInfo?.nextAction === "launch" && !issue && (
        <OpenFourLaunchPanel
          key={raise.address}
          launcher={raise.address}
          busy={busy || pending}
          connected={Boolean(walletClient) && !wrongNetwork}
          onLaunch={(input) => void handleStep(input)}
        />
      )}
    </ActionBlock.Provider>
  );

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <nav aria-label="Breadcrumb"><Link to="/raises" className="accent-link back-link"><ArrowLeft size={14} aria-hidden="true" /> All raises</Link></nav>
        {claimable && raise.launcherKind === "flap" && raise.launchedToken !== zeroAddress && (
          <div className="row-between notice-band">
            <div className="stack-xs">
              <strong>{raise.symbol} launched on Flap</strong>
              <FactStrip label="Flap access" items={[[Eye, "View without a wallet"], [Wallet, "Claim as contributor"]]} />
            </div>
            <div className="row-wrap">
              {raise.address.toLowerCase() === flapDemo.launcher.toLowerCase() && (
                <Link className="btn btn--primary btn--sm" to={dividendDemo}>See five payouts</Link>
              )}
              <a className="btn btn--secondary btn--sm" href={flapTokenUrl(raise.launchedToken)} target="_blank" rel="noreferrer">
                {raise.symbol} on Flap
              </a>
            </div>
          </div>
        )}
        {raise.launcherKind === "openfour" && (
          <div className="stack-xs" data-testid="openfour-raise-note">
            <strong>BSC Testnet · our own fork of OpenFour, not listed on Four.meme</strong>
            <FactStrip label="Fork terms" items={[
              [Signature, "Core signer approval · No tax vault"],
              [Lock, "Encrypted deposits"],
              [Eye, "Public addresses, timing and final total"],
              ...(ownModules ? [[Puzzle, <span className="with-hint">Our two modules
                <Hint label="About our two modules">
                  While the token is on its curve, only this raise can buy it. The token also stores which raise and factory
                  made it. Four.meme has not reviewed these modules.
                </Hint></span>] satisfies [typeof Puzzle, ReactNode]] : []),
            ]} />
            {raise.launchedToken !== zeroAddress && (
              <div className="row-wrap">
                <ForkTokenLinks token={raise.launchedToken} symbol={raise.symbol}
                  pool={raise.launchedPool === zeroAddress ? undefined : raise.launchedPool} />
              </div>
            )}
          </div>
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

        {raise.guest && <GuestGuide raise={raise} />}
        <AutoFinish key={`${raise.address}:${userAddr}`} raise={raise} receipts={receipts} blocked={wrongNetwork || pending || busy} reload={() => loadRaise({ quiet: true })} />
        {wrongNetwork && <p role="alert">Switch your wallet to BSC Testnet (chain 97) to continue.</p>}
        {status && (
          <div className="notice-band stack-xs">
            <p className="meta-txt" role="status">{status}</p>
          </div>
        )}

        <div className="raise-layout">
          <div className="raise-summary">
            <RaiseStatus data={raise}>
              <RaiseTimeline data={raise} next={stepInfo?.nextAction} receipts={receipts} onRecheck={recheck} />
            </RaiseStatus>
          </div>

          <aside className="raise-rail" aria-label="Your next step">
            {showClaims ? (
              <ClaimGuide key={`${raise.address}:${userAddr}`} raise={raise} />
            ) : (
              <>
                <RaiseNextStep data={raise} step={stepInfo} templateIssue={issue}>
                  {checkTemplate && raise.openFourParamsHash && !issue && (
                    <p className="meta-txt with-hint">Template hash {shortHex(raise.openFourParamsHash)} matches
                      <Hint label="About the template hash">The signer must still verify the factory and quote adapter.</Hint>
                    </p>
                  )}
                  {actions}
                  {userAddr && !issue && stepInfo?.nextAction === "wait-deadline" && (
                    <a className="btn btn--primary btn--sm" href="#contribute">{raise.list && !raise.list.admitted ? "Join the private list" : "Go to the contribution form"}</a>
                  )}
                  {(raise.state === 0 || raise.state === 1 || raise.state === 3) && (
                    <HintButton type="button" className="btn btn--secondary btn--sm" reason={busy && "Wait for the current step to finish before refreshing."}
                      onClick={async () => {
                        setBusy(true);
                        try { await loadRaise(); } finally { setBusy(false); }
                      }}>Refresh step</HintButton>
                  )}
                </RaiseNextStep>
                {userAddr && (
                  <RaiseBlock title="Your balances" privacy="locked">
                    <MyAmount key={`${raise.address}:${userAddr}:${refundHash}`} raise={raise} />
                    <ShareAmount key={`share:${userAddr}`} raise={raise} owner={userAddr} />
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
                <ActionBlock.Provider value={blocked}>
                <fieldset className="raise-deck" disabled={!!blocked}>
                  {raise.state === 0 && stepInfo?.nextAction === "wait-deadline" && (
                    <RaiseBlock id="contribute" title="Contribute" privacy="locked" wide>
                      <AuditorNote auditor={raise.auditor} launcher={raise.address} fork={raise.launcherKind === "openfour"} priced={raise.priced} />
                      {raise.creatorBps > 0 && (
                        <TokenSplit bps={raise.creatorBps} seconds={raise.vestingDuration} />
                      )}
                      {raise.list && <PrivateList raise={raise} list={raise.list} onJoined={() => void loadRaise()} />}
                      {issue ? <p className="meta-txt">Contributions are unavailable until the template check passes.</p>
                        : raise.list && !raise.list.admitted ? null
                        : <ContributeSteps key={`${raise.address}:${userAddr}`} raise={raise} onSuccess={() => void loadRaise()} />}
                    </RaiseBlock>
                  )}

                  {claimable && (
                    <>
                      <RaiseBlock id="claim-share" title={raise.priced ? "Tokens or money back" : "Token share"} privacy="locked">
                        <ClaimPanel raise={raise} onClaimed={() => void loadRaise()} />
                      </RaiseBlock>
                      {raise.launcherKind === "openfour" && (
                        <RaiseBlock id="claim-proceeds" title="Returned quote" privacy="locked">
                          <OpenFourLeftoverPanel raise={raise} />
                        </RaiseBlock>
                      )}
                      {hasTaxDividends(raise) && (
                        <RaiseBlock id="claim-proceeds" title="Tax dividends">
                          <VaultPanel raise={raise} />
                        </RaiseBlock>
                      )}
                    </>
                  )}
                </fieldset>
                </ActionBlock.Provider>

                <PrivacyMap data={raise} />
                <div className="raise-context">
                  <RaiseBlock title="What an observer can infer" plain>
                    <PrivacyFloor state={raise.state} contributorCount={raise.contributorCount} totalSealed={raise.totalSealed} sealsFailures={raise.sealsFailures} priced={raise.priced} minContributors={raise.minContributors} />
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
