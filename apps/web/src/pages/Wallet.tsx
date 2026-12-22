import { Hint, HintButton, walletHint } from "../components/HintButton";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Coins, Eye, Lock, Unlock, Shield, Signature, ArrowLeftRight, ChevronDown } from "lucide-react";
import { DetailRows } from "../components/DetailRows";
import { AssetPath } from "../components/AssetPath";
import { FactStrip } from "../components/FactStrip";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, parseEther, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  CQUOTE_ABI,
  CUSD_ADDRESS,
  CWBNB_ADDRESS,
  ERC20_ABI,
  QUOTE_USD_ADDRESS,
  WBNB_ABI,
  WBNB_ADDRESS,
  addressUrl,
  txUrl,
} from "../lib/contracts";
import { checkCToken, type CTokenCheck } from "../lib/ctoken-provenance";
import { decryptPublicHandleWithRetry, decryptUserHandle, formatUnits6, parseUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { walletAmount } from "../lib/wallet-amount";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { QuoteMark } from "../components/QuoteMark";
import { MotionSwap } from "../components/MotionSwap";
import { StealthBalanceViewer } from "../components/StealthBalanceViewer";
import { usePageMeta } from "../lib/use-page-meta";
import { waitForSuccess } from "../lib/wait-for-success";

export function Wallet() {
  usePageMeta(
    "Confidential token wallet",
    "Wrap public tokens into confidential cQUOTE, decrypt your own balance, or unwrap cTOKEN shares on BSC Testnet. Balances are encrypted; only your wallet can read them.",
  );
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [assetMode, setAssetMode] = useState<"cusd" | "cwbnb" | "custom">("cusd");
  const [customToken, setCustomToken] = useState("");
  const [amounts, setAmounts] = useState({ cusd: "100", cwbnb: "0.01", custom: "" });
  const amountInput = amounts[assetMode];
  const amount = walletAmount(amountInput);
  const setAmountInput = (value: string) => setAmounts((prev) => ({ ...prev, [assetMode]: value }));
  const [decryptedBalance, setDecryptedBalance] = useState<{
    token: Address;
    account: Address;
    handle: string;
    display: string;
  } | null>(null);
  const [pendingReqId, setPendingReqId] = useState<`0x${string}` | null>(null);
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const candidateToken: Address | null =
    assetMode === "cusd"
      ? CUSD_ADDRESS
      : assetMode === "cwbnb"
        ? CWBNB_ADDRESS
        : isAddress(customToken.trim())
          ? (customToken.trim() as Address)
          : null;

  const [tokenCheck, setTokenCheck] = useState<{ token: Address; check: CTokenCheck } | null>(null);
  useEffect(() => {
    if (!publicClient || !candidateToken) return;
    let cancelled = false;
    void checkCToken(publicClient, candidateToken).then((check) => {
      if (!cancelled) setTokenCheck({ token: candidateToken, check });
    });
    return () => {
      cancelled = true;
    };
  }, [publicClient, candidateToken]);
  const candidateCheck = candidateToken && tokenCheck?.token === candidateToken ? tokenCheck.check : null;
  const trustedToken = candidateCheck?.status === "trusted" ? candidateCheck.token : null;

  // Built-in assets come from the deployment file; a pasted address is usable only once its provenance checks out.
  const activeConfidentialToken: Address | null = assetMode === "custom" ? (trustedToken?.token ?? null) : candidateToken;

  const activeDecrypted =
    decryptedBalance &&
    activeConfidentialToken &&
    address &&
    decryptedBalance.token === activeConfidentialToken &&
    decryptedBalance.account === address
      ? decryptedBalance
      : null;

  const handleMintUsd = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    try {
      const hash = await walletClient.writeContract({
        address: QUOTE_USD_ADDRESS,
        abi: ERC20_ABI,
        functionName: "mint",
        args: [address, parseEther("2000")],
        account: address,
        chain: bscTestnet,
        gas: 200_000n,
      });
      setLastHash(hash);
      await waitForSuccess(publicClient, hash);
      setStatus("Minted 2,000 test USD cleanly.");
    } catch (err) {
      setStatus(describeError(err, "Mint failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleWrap = async () => {
    if (!walletClient || !publicClient || !address || !activeConfidentialToken || amount === null) return;
    setBusy(true);
    try {
      const check = await checkCToken(publicClient, activeConfidentialToken);
      if (check.status !== "trusted") {
        setStatus(`Wrap blocked. ${check.reason}`);
        return;
      }
      const { underlying, underlyingSymbol, symbol } = check.token;
      const rawWei = parseEther(amount);
      if (underlying.toLowerCase() === WBNB_ADDRESS.toLowerCase()) {
        setStatus("Depositing tBNB into WBNB...");
        const dHash = await walletClient.writeContract({
          address: WBNB_ADDRESS,
          abi: WBNB_ABI,
          functionName: "deposit",
          value: rawWei,
          account: address,
          chain: bscTestnet,
          gas: 120_000n,
        });
        setLastHash(dHash);
        await waitForSuccess(publicClient, dHash);
      }
      const allowance = await publicClient.readContract({
        address: underlying,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [address, activeConfidentialToken],
      });
      if (allowance < rawWei) {
        setStatus(`Approving ${underlyingSymbol} (${underlying}) for ${symbol} (${activeConfidentialToken})...`);
        const aHash = await walletClient.writeContract({
          address: underlying,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [activeConfidentialToken, rawWei],
          account: address,
          chain: bscTestnet,
          gas: 120_000n,
        });
        setLastHash(aHash);
        await waitForSuccess(publicClient, aHash);
      }
      setStatus(`Wrapping ${underlyingSymbol} into confidential ${symbol}...`);
      const wHash = await walletClient.writeContract({
        address: activeConfidentialToken,
        abi: CQUOTE_ABI,
        functionName: "wrap",
        args: [address, rawWei],
        account: address,
        chain: bscTestnet,
        gas: 1_500_000n,
      });
      setLastHash(wHash);
      await waitForSuccess(publicClient, wHash);
      setStatus("Wrapped cleanly.");
    } catch (err) {
      setStatus(describeError(err, "Wrap failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleDecryptBalance = async () => {
    if (!walletClient || !publicClient || !address || !activeConfidentialToken) return;
    setBusy(true);
    try {
      const handle = await publicClient.readContract({
        address: activeConfidentialToken,
        abi: CQUOTE_ABI,
        functionName: "confidentialBalanceOf",
        args: [address],
      });
      const clear = await decryptUserHandle({
        publicClient,
        walletClient,
        handle,
        contractAddress: activeConfidentialToken,
      });
      setDecryptedBalance({
        token: activeConfidentialToken,
        account: address,
        handle,
        display: formatUnits6(clear),
      });
      setStatus("Decrypted confidential balance locally.");
    } catch (err) {
      setStatus(describeError(err, "Decryption failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleUnwrapTwoStep = async () => {
    if (!walletClient || !publicClient || !address || !activeConfidentialToken || amount === null) return;
    setBusy(true);
    try {
      const units6 = parseUnits6(amount);
      setStatus("Step 1/2: Submitting confidential unwrap request...");
      const reqHash = await walletClient.writeContract({
        address: activeConfidentialToken,
        abi: CQUOTE_ABI,
        functionName: "unwrap",
        args: [address, address, units6],
        account: address,
        chain: bscTestnet,
        gas: 2_000_000n,
      });
      setLastHash(reqHash);
      const rcpt = await waitForSuccess(publicClient, reqHash);
      // Find UnwrapRequested log topic if needed or search latest request log
      const unwrapTopic = rcpt.logs.find((l) => l.address.toLowerCase() === activeConfidentialToken.toLowerCase() && l.topics.length >= 2)?.topics[1];
      if (!unwrapTopic) {
        setStatus("Unwrap requested; verify request handle before finalizing.");
        return;
      }
      setPendingReqId(unwrapTopic);
      const { clearValue, decryptionProof } = await decryptPublicHandleWithRetry({
        publicClient,
        walletClient,
        handle: unwrapTopic,
        label: "unwrapAmount",
        onAttempt: (a, max) => setStatus(`Step 2/2: Waiting for Zama KMS unwrap proof (${a}/${max})...`),
      });
      const finHash = await walletClient.writeContract({
        address: activeConfidentialToken,
        abi: CQUOTE_ABI,
        functionName: "finalizeUnwrap",
        args: [unwrapTopic, clearValue, decryptionProof],
        account: address,
        chain: bscTestnet,
        gas: 1_500_000n,
      });
      setLastHash(finHash);
      await waitForSuccess(publicClient, finHash);
      setStatus(`Unwrapped ${formatUnits6(clearValue)} back to plain ERC-20 tokens.`);
    } catch (err) {
      setStatus(describeError(err, "Unwrap failed"));
    } finally {
      setBusy(false);
    }
  };

  const actionHint = !address
    ? "Connect your wallet on BSC Testnet to continue."
    : !candidateToken
      ? "Enter a valid cTOKEN address."
      : !candidateCheck && assetMode === "custom"
        ? "Checking that this cTOKEN came from CipherRaise..."
        : candidateCheck?.status === "untrusted" && assetMode === "custom"
          ? candidateCheck.reason
          : busy
            ? "Waiting for confirmation."
            : null;
  const amountHint = actionHint || (amount === null && "Enter a positive amount without thousands separators, or choose a preset.");

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <header className="stack-xs">
          <h1>Token wallet</h1>
          <Link to="/visible" className="accent-link row-wrap"><Eye size={16} aria-hidden="true" />Wrap and unwrap amounts are public.</Link>
        </header>

        <div className="wb-layout" data-rail-first data-testid="wallet-workbench">
          <div className="wb-main">
            <section className="wb-section" aria-labelledby="wallet-sec-asset">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">1</span>
                <div>
                  <h2 id="wallet-sec-asset" className="wb-section__title">Choose an asset</h2>
                </div>
              </header>
              <div className="choice-grid asset-choices" role="group" aria-label="Confidential asset">
                <button type="button" className="quick-chip" aria-pressed={assetMode === "cusd"} onClick={() => setAssetMode("cusd")}>
                  <QuoteMark token="cUSD" />
                  <span>cUSD <small>BSC Testnet USD</small></span>
                </button>
                <button type="button" className="quick-chip" aria-pressed={assetMode === "cwbnb"} onClick={() => setAssetMode("cwbnb")}>
                  <QuoteMark token="cWBNB" />
                  <span>cWBNB <small>Wrapped BNB</small></span>
                </button>
                <button type="button" className="quick-chip" aria-pressed={assetMode === "custom"} onClick={() => setAssetMode("custom")}>
                  <Coins size={28} aria-hidden="true" />
                  <span>Custom <small>cTOKEN</small></span>
                </button>
              </div>
              {assetMode !== "custom" && <div aria-live="polite">
                <AssetPath label="Wrap preview" stages={[
                  [Eye, assetMode === "cusd" ? "Test USD" : "tBNB to WBNB", "Public amount"],
                  [Lock, assetMode === "cusd" ? "cUSD" : "cWBNB", "Encrypted balance"],
                ]} />
              </div>}
              {assetMode === "custom" && (
                <MotionSwap swapKey="custom-input">
                  <div className="field-group">
                    <label htmlFor="wallet-custom-token" className="meta-txt">
                      cTOKEN address from a launched raise
                    </label>
                    <input
                      id="wallet-custom-token"
                      type="text"
                      className="input num"
                      placeholder="0x..."
                      value={customToken}
                      onChange={(e) => setCustomToken(e.target.value)}
                    />
                  </div>
                </MotionSwap>
              )}
              {trustedToken && (
                <details className="asset-contracts" key={trustedToken.token} open={assetMode === "custom"} data-testid="wallet-ctoken-details">
                  <summary>
                    <Shield size={16} aria-hidden="true" />
                    <span>{trustedToken.name} ({trustedToken.symbol}) · Contracts</span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <DetailRows rows={[
                    [trustedToken.symbol, <a href={addressUrl(trustedToken.token)} target="_blank" rel="noreferrer" className="accent-link num">
                      {trustedToken.token}
                    </a>],
                    [`Wraps ${trustedToken.underlyingSymbol}`, <a href={addressUrl(trustedToken.underlying)} target="_blank" rel="noreferrer" className="accent-link num">
                      {trustedToken.underlying}
                    </a>],
                    ["Source", trustedToken.source.kind === "quote" ? "CipherRaise deployment" : <>
                      {trustedToken.source.factory} factory · Share token of raise
                      <a href={addressUrl(trustedToken.source.launcher)} target="_blank" rel="noreferrer" className="accent-link num">
                        {trustedToken.source.launcher}
                      </a>
                    </>],
                  ]} />
                </details>
              )}
              {assetMode === "custom" && candidateCheck?.status === "untrusted" && (
                <p className="meta-txt" role="alert" data-testid="wallet-ctoken-refused">
                  {candidateCheck.reason} Wrap, approve and deposit stay disabled.
                </p>
              )}
            </section>

            <section className="wb-section" aria-labelledby="wallet-sec-balance">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">2</span>
                <div>
                  <h2 id="wallet-sec-balance" className="wb-section__title">Amount and balance</h2>
                </div>
              </header>
              <div className="wb-balance">
                <div className="field-group">
                  <label htmlFor="wallet-amount" className="meta-txt">
                    Amount in {assetMode === "cwbnb" ? "BNB" : assetMode === "cusd" ? "USD" : "tokens"} (up to 6 decimals)
                  </label>
                  <input
                    id="wallet-amount"
                    type="text"
                    inputMode="decimal"
                    className="input num"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    aria-invalid={amount === null}
                    aria-describedby={amount === null ? "wallet-format" : undefined}
                  />
                  {amount === null && (
                    <span className="meta-txt" id="wallet-format">
                      Skip thousands separators (2000). For three decimal places after a comma, add a zero: 1,1250 equals 1.125.
                    </span>
                  )}
                  <div className="chip-row" role="group" aria-label="Quick amount presets">
                    {(assetMode === "cwbnb" ? ["0.005", "0.01", "0.05", "0.1"] : ["10", "100", "500", "1000"]).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="quick-chip num"
                        aria-pressed={amount === amt}
                        onClick={() => setAmountInput(amt)}
                      >
                        {amt} {assetMode === "cwbnb" ? "BNB" : assetMode === "custom" ? "tokens" : "USD"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vault-readout">
                  <span className="label-txt">
                    My balance{" "}
                    <span className="privacy-chip" data-access="locked">
                      {activeDecrypted ? <Unlock size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
                      {activeDecrypted ? "Decrypted" : "Locked"}
                    </span>
                  </span>
                  <p className="fig wb-balance__num num" aria-live="polite">{activeDecrypted?.display ?? (address ? "Encrypted" : "Not connected")}</p>
                  {activeDecrypted && (
                    <div className="vault-readout__cipher num">
                      <span>ERC-7984 handle</span>
                      <span>{activeDecrypted.handle.slice(0, 6)}…{activeDecrypted.handle.slice(-4)}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="wb-section" aria-labelledby="wallet-sec-actions">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">3</span>
                <div>
                  <h2 id="wallet-sec-actions" className="wb-section__title">Wallet actions</h2>
                  <p className="meta-txt" id="wallet-action-hint" aria-live="polite">
                    {address ? actionHint : null}
                  </p>
                </div>
              </header>
              <MotionSwap swapKey={assetMode} className="wb-actions">
                {assetMode === "cusd" && (
                  <div className="wb-action">
                    <p className="meta-txt">No monetary value</p>
                    <HintButton type="button" className="btn btn--secondary btn--sm" reason={walletHint(busy, address)} onClick={handleMintUsd}>
                      <Coins size={14} aria-hidden="true" />
                      Mint 2,000 test USD
                    </HintButton>
                  </div>
                )}
                <div className="wb-action">
                  <FactStrip label="Wrap" items={[[Eye, "Public amount"], [Lock, "Encrypted balance"]]} />
                  <HintButton type="button" className="btn btn--primary btn--sm" reason={amountHint} onClick={handleWrap}>
                    <Shield size={14} aria-hidden="true" />
                    <span>Wrap to confidential</span>
                  </HintButton>
                </div>
                <div className="wb-action">
                  <FactStrip label="Decryption" items={[[Signature, "Sign to read in this browser"]]} />
                  <HintButton type="button" className="btn btn--secondary btn--sm" reason={actionHint} onClick={handleDecryptBalance}>
                    <Eye size={14} aria-hidden="true" />
                    <span>Decrypt my balance</span>
                  </HintButton>
                </div>
                <div className="wb-action">
                  <div className="stack-xs">
                    <FactStrip label="Unwrap" items={[[ArrowLeftRight, "2 transactions"], [Eye, <span className="with-hint">Public amount
                      <Hint label="About unwrapping">A full unwrap can reveal your deposit. So can unwrapping what was left after you contributed.</Hint></span>]]} />
                  </div>
                  <HintButton type="button" className="btn btn--secondary btn--sm" reason={amountHint} onClick={handleUnwrapTwoStep}>
                    <Unlock size={14} aria-hidden="true" />
                    <span>Two-step unwrap</span>
                  </HintButton>
                </div>
              </MotionSwap>
            </section>
          </div>

          <aside className="wb-rail" aria-label="Connection and result">
            <ConnectPrompt primary><Link to="/sandbox?tour=1" className="accent-link">Try simulated balances instead</Link></ConnectPrompt>

            {(status || pendingReqId) && (
              <section className="raise-card">
                <h2 className="raise-card__title">Latest result</h2>
                <div className="raise-card__body stack-xs">
                  {pendingReqId && <p className="meta-txt num">Latest unwrap handle: {pendingReqId}</p>}
                  {status && (
                    <p className="meta-txt" role="status">
                      {status}
                    </p>
                  )}
                  {lastHash && (
                    <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="accent-link meta-txt num">
                      View transaction {lastHash}
                    </a>
                  )}
                </div>
              </section>
            )}
          </aside>
        </div>
        <StealthBalanceViewer defaultToken={activeConfidentialToken} />
      </div>
    </div>
  );
}
