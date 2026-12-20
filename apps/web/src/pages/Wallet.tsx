import { useState } from "react";
import { AlertTriangle, Coins, Eye, Lock, Unlock, Shield } from "lucide-react";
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
  txUrl,
} from "../lib/contracts";
import { decryptPublicHandleWithRetry, decryptUserHandle, formatUnits6, parseUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { MotionSwap } from "../components/MotionSwap";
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
  const [amountInput, setAmountInput] = useState("100");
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

  const activeConfidentialToken: Address | null =
    assetMode === "cusd"
      ? CUSD_ADDRESS
      : assetMode === "cwbnb"
        ? CWBNB_ADDRESS
        : isAddress(customToken.trim())
          ? (customToken.trim() as Address)
          : null;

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
    if (!walletClient || !publicClient || !address || !activeConfidentialToken) return;
    setBusy(true);
    try {
      const underlying = await publicClient.readContract({
        address: activeConfidentialToken,
        abi: CQUOTE_ABI,
        functionName: "underlying",
      });
      const rawWei = parseEther(amountInput.trim());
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
        setStatus("Approving underlying token for confidential wrapper...");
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
      setStatus("Wrapping public tokens into confidential ERC-7984 units...");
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
    if (!walletClient || !publicClient || !address || !activeConfidentialToken) return;
    setBusy(true);
    try {
      const units6 = parseUnits6(amountInput);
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

  const cannotAct = busy || !address || !activeConfidentialToken;
  // Says why the buttons are off, in words next to them, because a disabled button cannot explain itself.
  const actionHint = !address
    ? "Connect a wallet to turn these on."
    : !activeConfidentialToken
      ? "Paste a valid cTOKEN address above to turn these on."
      : busy
        ? "Working on it. The buttons come back when the transaction settles."
        : null;

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <div className="stack-xs">
          <h1>Confidential token wallet</h1>
          <p className="lead">Wrap public tokens into cQUOTE, decrypt your ERC-7984 balance, or unwrap cTOKEN shares.</p>
        </div>

        <ul className="visual-strip" aria-label="Wallet lifecycle">
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <Shield size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>1. Wrap to cQUOTE</span>
            </span>
            <span className="meta-txt">Public ERC-20 → encrypted ERC-7984 balance.</span>
          </li>
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <Eye size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>2. Decrypt locally</span>
            </span>
            <span className="meta-txt">Sign a Zama permit to view your balance in-browser.</span>
          </li>
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <Unlock size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>3. Two-step unwrap</span>
            </span>
            <span className="meta-txt">Convert cTOKEN back to plain ERC-20 in stages.</span>
          </li>
        </ul>

        <div className="wb-layout" data-rail-first data-testid="wallet-workbench">
          <div className="wb-main">
            <section className="wb-section" aria-labelledby="wallet-sec-asset">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">1</span>
                <div>
                  <h2 id="wallet-sec-asset" className="wb-section__title">Choose an asset</h2>
                  <p className="meta-txt">Everything below acts on this confidential token.</p>
                </div>
              </header>
              <div className="seg-group" role="group" aria-label="Confidential asset">
                <button type="button" className="seg-btn" aria-pressed={assetMode === "cusd"} onClick={() => setAssetMode("cusd")}>
                  cUSD (BSC Testnet USD)
                </button>
                <button type="button" className="seg-btn" aria-pressed={assetMode === "cwbnb"} onClick={() => setAssetMode("cwbnb")}>
                  cWBNB (Wrapped BNB)
                </button>
                <button type="button" className="seg-btn" aria-pressed={assetMode === "custom"} onClick={() => setAssetMode("custom")}>
                  Custom cTOKEN
                </button>
              </div>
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
            </section>

            <section className="wb-section" aria-labelledby="wallet-sec-balance">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">2</span>
                <div>
                  <h2 id="wallet-sec-balance" className="wb-section__title">Amount and balance</h2>
                  <p className="meta-txt">Your balance is encrypted. Only your wallet can read it.</p>
                </div>
              </header>
              <div className="wb-balance">
                <div className="field-group">
                  <label htmlFor="wallet-amount" className="meta-txt">
                    Amount (e.g. 100, up to 6 decimals)
                  </label>
                  <input
                    id="wallet-amount"
                    type="text"
                    className="input num"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                  />
                  <div className="chip-row" role="group" aria-label="Quick amount presets">
                    {(assetMode === "cwbnb" ? ["0.005", "0.01", "0.05", "0.1"] : ["10", "100", "500", "1000"]).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="quick-chip num"
                        aria-pressed={amountInput.trim() === amt}
                        onClick={() => setAmountInput(amt)}
                      >
                        {amt} {assetMode === "cwbnb" ? "BNB" : assetMode === "custom" ? "tokens" : "USD"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vault-readout">
                  <span className="label-txt">
                    My confidential balance{" "}
                    <span className="privacy-chip" data-access="locked">
                      <Lock size={12} aria-hidden="true" />
                      {activeDecrypted ? "Decrypted" : "Locked"}
                    </span>
                  </span>
                  <p className="fig wb-balance__num num" aria-live="polite">{activeDecrypted?.display ?? (address ? "Encrypted" : "Not connected")}</p>
                  <div className="vault-readout__cipher num" aria-hidden="true">
                    <span>ERC-7984 handle</span>
                    <span>
                      {activeDecrypted
                        ? `${activeDecrypted.handle.slice(0, 6)}…${activeDecrypted.handle.slice(-4)} · unlocked locally`
                        : address
                          ? "euint64 · decrypt to read"
                          : "Connect wallet to read"}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="wb-section" aria-labelledby="wallet-sec-actions">
              <header className="wb-section__head">
                <span className="wb-section__num num" aria-hidden="true">3</span>
                <div>
                  <h2 id="wallet-sec-actions" className="wb-section__title">What do you want to do?</h2>
                  <p className="meta-txt" id="wallet-action-hint" aria-live="polite">
                    {actionHint ?? "Each action says what it does before you press it."}
                  </p>
                </div>
              </header>
              <MotionSwap swapKey={assetMode}>
              <div className="wb-actions">
                {assetMode === "cusd" && (
                  <div className="wb-action">
                    <h3 className="wb-action__title">
                      <Coins size={16} aria-hidden="true" />
                      Get test USD
                    </h3>
                    <p className="meta-txt">Mint free testnet USD to wrap.</p>
                    <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !address} onClick={handleMintUsd}>
                      Mint 2,000 test USD
                    </button>
                  </div>
                )}
                <div className="wb-action">
                  <h3 className="wb-action__title">
                    <Shield size={16} aria-hidden="true" />
                    Wrap
                  </h3>
                  <p className="meta-txt">Convert into encrypted cQUOTE (wrap amount is public on-chain).</p>
                  <button type="button" className="btn btn--primary btn--sm" disabled={cannotAct} onClick={handleWrap}>
                    <Shield size={14} aria-hidden="true" />
                    <span>Wrap to confidential</span>
                  </button>
                </div>
                <div className="wb-action">
                  <h3 className="wb-action__title">
                    <Eye size={16} aria-hidden="true" />
                    Decrypt
                  </h3>
                  <p className="meta-txt">Reveal your balance locally — nobody else sees it.</p>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={cannotAct} onClick={handleDecryptBalance}>
                    <Eye size={14} aria-hidden="true" />
                    <span>Decrypt my balance</span>
                  </button>
                </div>
                <div className="wb-action">
                  <h3 className="wb-action__title">
                    <Unlock size={16} aria-hidden="true" />
                    Unwrap
                  </h3>
                  <p className="meta-txt">Convert back to plain ERC-20 in two transactions.</p>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={cannotAct} onClick={handleUnwrapTwoStep}>
                    <Unlock size={14} aria-hidden="true" />
                    <span>Two-step unwrap</span>
                  </button>
                </div>
              </div>
              </MotionSwap>
            </section>
          </div>

          <aside className="wb-rail" aria-label="Connection, privacy note and result">
            <ConnectPrompt>Connect a BSC Testnet wallet to mint, wrap, decrypt or unwrap. You can look around without one.</ConnectPrompt>

            <div className="notice-band notice-band--warn row-wrap">
              <AlertTriangle size={16} aria-hidden="true" />
              <p className="meta-txt">
                Unwrapping your full cTOKEN share at once reveals its size (and your original deposit). Unwrap in stages to keep it private.
              </p>
            </div>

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
      </div>
    </div>
  );
}
