import { useState } from "react";
import { AlertTriangle, Send, FileSignature } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { BSC_TESTNET_CHAIN_ID, LAUNCHER_ABI, txUrl } from "../lib/contracts";
import type { RaiseSnapshot } from "./RaiseStatus";
import { describeError } from "../lib/friendly-error";

interface ClaimVoucher {
  contributor: Address;
  recipient: Address;
  relayerFeeBps: number;
  deadline: string;
  signature: Hex;
}

export function ClaimPanel({ raise, onClaimed }: { raise: RaiseSnapshot; onClaimed: () => void }) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [recipient, setRecipient] = useState("");
  const [feeBps, setFeeBps] = useState("200");
  const [voucherJson, setVoucherJson] = useState("");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isLaunched = raise.state === 4 && raise.shareToken !== "0x0000000000000000000000000000000000000000";

  const handleDirectClaimTo = async () => {
    if (!walletClient || !publicClient || !address) return;
    const dest = recipient.trim() || address;
    if (!isAddress(dest)) {
      setStatus("Enter a valid recipient address.");
      return;
    }
    setBusy(true);
    setStatus(`Submitting confidential claimTo(${dest})...`);
    try {
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: dest === address ? "claim" : "claimTo",
        args: dest === address ? [] : [dest],
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus(`Encrypted c${raise.symbol} share transferred to ${dest}.`);
      onClaimed();
    } catch (err) {
      setStatus(describeError(err, "Claim reverted"));
    } finally {
      setBusy(false);
    }
  };

  const handleSignVoucher = async () => {
    if (!walletClient || !publicClient || !address) return;
    const dest = recipient.trim() || address;
    if (!isAddress(dest)) {
      setStatus("Enter a valid recipient address before signing.");
      return;
    }
    const bpsNum = Number(feeBps);
    if (!Number.isInteger(bpsNum) || bpsNum < 0 || bpsNum > 500) {
      setStatus("Relayer tip must be between 0 and 500 bps (max 5%).");
      return;
    }
    setBusy(true);
    try {
      const nonce = await publicClient.readContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: "claimNonces",
        args: [address],
      });
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const signature = await walletClient.signTypedData({
        account: address,
        domain: {
          name: "CipherRaiseLauncher",
          version: "2",
          chainId: BSC_TESTNET_CHAIN_ID,
          verifyingContract: raise.address,
        },
        types: {
          ClaimTo: [
            { name: "contributor", type: "address" },
            { name: "recipient", type: "address" },
            { name: "relayerFeeBps", type: "uint16" },
            { name: "nonce", type: "uint256" },
            { name: "deadline", type: "uint256" },
          ],
        },
        primaryType: "ClaimTo",
        message: {
          contributor: address,
          recipient: dest,
          relayerFeeBps: bpsNum,
          nonce,
          deadline,
        },
      });
      const voucher: ClaimVoucher = {
        contributor: address,
        recipient: dest,
        relayerFeeBps: bpsNum,
        deadline: deadline.toString(),
        signature,
      };
      setVoucherJson(JSON.stringify(voucher, null, 2));
      setStatus("Signed EIP-712 claim voucher. Any relayer wallet can now submit it.");
    } catch (err) {
      setStatus(describeError(err, "Signature cancelled"));
    } finally {
      setBusy(false);
    }
  };

  const handleRelayVoucher = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(voucherJson) as ClaimVoucher;
      setStatus(`Submitting EIP-712 claimToWithSig for ${parsed.contributor}...`);
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: "claimToWithSig",
        args: [parsed.contributor, parsed.recipient, parsed.relayerFeeBps, BigInt(parsed.deadline), parsed.signature],
        account: address,
        chain: bscTestnet,
        gas: 4_000_000n,
      });
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus("Relayed claimToWithSig succeeded cleanly.");
      onClaimed();
    } catch (err) {
      setStatus(describeError(err, "Relayed claim reverted"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-md" data-testid="claim-panel">
      <div className="row-wrap">
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy || !address || !isLaunched}
          onClick={handleDirectClaimTo}
        >
          <Send size={14} aria-hidden="true" />
          <span>{recipient.trim() ? "Claim to recipient" : "Claim share"}</span>
        </button>
      </div>

      <details className="advanced">
        <summary>Another address or voucher</summary>
        <div className="stack-md advanced__body">
          <div className="grid-2">
            <div className="field-group">
              <label htmlFor="claim-recipient" className="meta-txt">
                Recipient address (leave empty for connected wallet)
              </label>
              <input
                id="claim-recipient"
                type="text"
                className="input num"
                placeholder={address ?? "0x..."}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                disabled={!isLaunched}
              />
            </div>
            <div className="field-group">
              <label htmlFor="claim-fee" className="meta-txt">
                Relayer tip (bps, 0 to 500)
              </label>
              <input
                id="claim-fee"
                type="number"
                min={0}
                max={500}
                className="input num"
                value={feeBps}
                onChange={(e) => setFeeBps(e.target.value)}
                disabled={!isLaunched}
              />
            </div>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busy || !address || !isLaunched}
              onClick={handleSignVoucher}
            >
              <FileSignature size={14} aria-hidden="true" />
              <span>Sign EIP-712 claim voucher</span>
            </button>
          </div>

          <div className="field-group">
            <label htmlFor="claim-voucher" className="meta-txt">
              EIP-712 relay voucher JSON (sign above or paste from another wallet)
            </label>
            <textarea
              id="claim-voucher"
              rows={4}
              className="input num"
              placeholder='{"contributor":"0x...","recipient":"0x...","relayerFeeBps":200,"deadline":"...","signature":"0x..."}'
              value={voucherJson}
              onChange={(e) => setVoucherJson(e.target.value)}
              disabled={!isLaunched}
            />
            <div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={busy || !address || !isLaunched || !voucherJson.trim()}
                onClick={handleRelayVoucher}
              >
                Relay claimToWithSig
              </button>
            </div>
          </div>
        </div>
      </details>

      <div className="notice-band row-wrap">
        <AlertTriangle size={16} aria-hidden="true" />
        <p className="meta-txt">
          Unwrapping your whole c{raise.symbol} share to plain {raise.symbol} in one transaction reveals its size, and
          with it your contribution.
        </p>
      </div>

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
  );
}
