import { useState } from "react";
import { AlertTriangle, Eye, Unlock, Shield } from "lucide-react";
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

export function Wallet() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [assetMode, setAssetMode] = useState<"cusd" | "cwbnb" | "custom">("cusd");
  const [customToken, setCustomToken] = useState("");
  const [amountInput, setAmountInput] = useState("100");
  const [balanceDisplay, setBalanceDisplay] = useState<string | null>(null);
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
      await publicClient.waitForTransactionReceipt({ hash });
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
        await publicClient.waitForTransactionReceipt({ hash: dHash });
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
        await publicClient.waitForTransactionReceipt({ hash: aHash });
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
      await publicClient.waitForTransactionReceipt({ hash: wHash });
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
      setBalanceDisplay(formatUnits6(clear));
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
      const rcpt = await publicClient.waitForTransactionReceipt({ hash: reqHash });
      // Find UnwrapRequested log topic if needed or search latest request log
      const unwrapTopic = rcpt.logs.find((l) => l.address.toLowerCase() === activeConfidentialToken.toLowerCase() && l.topics.length >= 2)?.topics[1];
      if (!unwrapTopic) {
        setStatus("Unwrap requested; verify request handle before finalizing.");
        return;
      }
      setPendingReqId(unwrapTopic);
      const { clearValue, decryptionProof } = await decryptPublicHandleWithRetry({
        publicClient,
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
      await publicClient.waitForTransactionReceipt({ hash: finHash });
      setStatus(`Unwrapped ${formatUnits6(clearValue)} back to plain ERC-20 tokens.`);
    } catch (err) {
      setStatus(describeError(err, "Unwrap failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <div className="stack-xs">
          <h1>Confidential token wallet</h1>
          <p className="lead">Wrap public tokens into cQUOTE, decrypt your ERC-7984 balance, or unwrap cTOKEN shares.</p>
        </div>

        <div className="well stack-md" data-testid="wallet-workbench">
          <div className="row-wrap">
            <span className="label-txt">Confidential asset</span>
            <div className="seg-group">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={assetMode === "cusd"}
                onClick={() => setAssetMode("cusd")}
              >
                cUSD (BSC Testnet USD)
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={assetMode === "cwbnb"}
                onClick={() => setAssetMode("cwbnb")}
              >
                cWBNB (Wrapped BNB)
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={assetMode === "custom"}
                onClick={() => setAssetMode("custom")}
              >
                Custom cTOKEN
              </button>
            </div>
          </div>

          {assetMode === "custom" && (
            <div className="field-group">
              <label htmlFor="wallet-custom-token" className="meta-txt">
                Share wrapper address (cTOKEN from a launched raise)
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
          )}

          <ConnectPrompt>Connect a BSC Testnet wallet to mint, wrap, decrypt or unwrap. You can look around without one.</ConnectPrompt>

          <div className="grid-2">
            <div className="field-group">
              <label htmlFor="wallet-amount" className="meta-txt">
                Amount, as a plain number such as 100 (up to 6 decimals)
              </label>
              <input
                id="wallet-amount"
                type="text"
                className="input num"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
              />
            </div>
            <div className="stack-xs">
              <span className="label-txt">My confidential balance</span>
              <span className="fig fig--stat num">{balanceDisplay ?? (address ? "Encrypted" : "Not connected")}</span>
            </div>
          </div>

          <div className="row-wrap">
            {assetMode === "cusd" && (
              <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !address} onClick={handleMintUsd}>
                Mint 2,000 test USD
              </button>
            )}
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={busy || !address || !activeConfidentialToken}
              onClick={handleWrap}
            >
              <Shield size={14} aria-hidden="true" />
              <span>Wrap to confidential</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busy || !address || !activeConfidentialToken}
              onClick={handleDecryptBalance}
            >
              <Eye size={14} aria-hidden="true" />
              <span>Decrypt my balance</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busy || !address || !activeConfidentialToken}
              onClick={handleUnwrapTwoStep}
            >
              <Unlock size={14} aria-hidden="true" />
              <span>Two-step unwrap</span>
            </button>
          </div>

          <div className="notice-band notice-band--warn row-wrap">
            <AlertTriangle size={16} aria-hidden="true" />
            <p className="meta-txt">
              Privacy note: converting your entire cTOKEN share back to plain tokens in one transaction shows its size,
              and with it your original raise contribution. Partial unwraps reveal only a lower bound.
            </p>
          </div>

          {pendingReqId && <p className="meta-txt num">Latest unwrap handle: {pendingReqId}</p>}
          {status && (
            <div className="stack-xs">
              <p className="meta-txt" role="status">{status}</p>
              {lastHash && (
                <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="accent-link meta-txt num">
                  View transaction {lastHash}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
