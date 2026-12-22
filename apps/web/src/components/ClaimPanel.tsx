import { Hint, HintButton, walletHint } from "./HintButton";
import { PayoutCheck } from "./PayoutCheck";
import { StealthRecipientControl } from "./StealthRecipientControl";
import { useState } from "react";
import { AlertTriangle, Send, FileSignature } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { BSC_TESTNET_CHAIN_ID, LAUNCHER_ABI, txUrl } from "../lib/contracts";
import { claimTypedData } from "../lib/claim-typed-data";
import { LAUNCHER_BOUND_RELAYER_MAJOR, LEGACY_SIGNED_CLAIM_NOTE, majorVersion } from "../lib/contract-version";
import type { RaiseSnapshot } from "./RaiseStatus";
import { describeError } from "../lib/friendly-error";
import { waitForRaiseTx } from "../lib/raise-receipts";

interface ClaimVoucher {
  contributor: Address;
  recipient: Address;
  relayer: Address;
  deadline: string;
  signature: Hex;
}

export function ClaimPanel({ raise, onClaimed }: { raise: RaiseSnapshot; onClaimed: () => void }) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [recipient, setRecipient] = useState("");
  const [relayerInput, setRelayerInput] = useState("");
  const [voucherJson, setVoucherJson] = useState("");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState(false);

  async function checkClaim(contributor: Address) {
    if (!publicClient) throw new Error("BSC Testnet unavailable.");
    const taken = await publicClient.readContract({
      address: raise.address, abi: LAUNCHER_ABI, functionName: "claimed", args: [contributor],
    });
    if (taken) {
      if (contributor.toLowerCase() === address?.toLowerCase()) setClaimed(true);
      throw new Error("This wallet already claimed its share.");
    }
  }

  const canSignClaims =
    raise.launcherKind === "openfour" || majorVersion(raise.launcherVersion) >= LAUNCHER_BOUND_RELAYER_MAJOR;
  const isLaunched = raise.state === 4 && raise.shareToken !== "0x0000000000000000000000000000000000000000";
  const shareHint = !isLaunched ? "Wait for the token to launch before claiming shares."
    : !address ? "Select Connect testnet and choose the wallet you used to contribute."
    : walletHint(busy, walletClient);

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
      await checkClaim(address);
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: dest === address ? "claim" : "claimTo",
        args: dest === address ? [] : [dest],
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "share", hash));
      setClaimed(true);
      setStatus(`Encrypted c${raise.symbol} share transferred to ${dest}.`);
      onClaimed();
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the share claim"));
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
    const relayer = relayerInput.trim();
    if (!isAddress(relayer)) {
      setStatus("Enter the address of the wallet that will submit the voucher. Only that wallet can use it.");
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
        ...claimTypedData({
          kind: "launcher",
          chainId: BSC_TESTNET_CHAIN_ID,
          verifyingContract: raise.address,
          contributor: address,
          recipient: dest,
          relayer,
          nonce,
          deadline,
        }),
      });
      const voucher: ClaimVoucher = {
        contributor: address,
        recipient: dest,
        relayer,
        deadline: deadline.toString(),
        signature,
      };
      setVoucherJson(JSON.stringify(voucher, null, 2));
      setStatus(`Signed EIP-712 claim voucher. Only ${relayer} can submit it, and that wallet pays the gas.`);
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
      if (parsed.relayer.toLowerCase() !== address.toLowerCase()) {
        setStatus(`This voucher can only be submitted by ${parsed.relayer}. Connect that wallet to relay it.`);
        return;
      }
      await checkClaim(parsed.contributor);
      setStatus(`Submitting EIP-712 claimToWithSig for ${parsed.contributor}...`);
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: LAUNCHER_ABI,
        functionName: "claimToWithSig",
        args: [parsed.contributor, parsed.recipient, parsed.relayer, BigInt(parsed.deadline), parsed.signature],
        account: address,
        chain: bscTestnet,
        gas: 4_000_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "relayShare", hash));
      setStatus("Relayed claimToWithSig succeeded cleanly.");
      onClaimed();
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the relayed claim"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-md" data-testid="claim-panel">
      <div className="claim-actions">
        <div className="claim-warning meta-txt">
          <AlertTriangle size={16} aria-hidden="true" />
          <p className="with-hint">
            Unwrap amounts are public
            <Hint label="About unwrapping">
              A full c{raise.symbol} unwrap, dividend or refund can reveal your contribution, even at a fresh address.
            </Hint>
          </p>
          {raise.launcherKind === "flap" && raise.revealedTotal > raise.hardCap && (
            <p className="with-hint">
              Includes your part above the cap
              <Hint label="About the part above the cap">The raise took in more than its maximum. This claim also returns your part of the rest, as encrypted c{raise.quoteSymbol}.</Hint>
            </p>
          )}
        </div>
        <HintButton
          type="button"
          className="btn btn--primary"
          reason={claimed ? "This wallet already claimed its share. Switch to another contributing wallet to claim again." : shareHint}
          onClick={handleDirectClaimTo}
        >
          <Send size={14} aria-hidden="true" />
          <span>{claimed ? "Share claimed" : recipient.trim() ? "Claim to recipient" : "Claim share"}</span>
        </HintButton>
      </div>

      <details className="advanced">
        <summary>Another address or voucher</summary>
        <div className="stack-md advanced__body">
          <div className="grid-2">
            <div className="field-group">
              <div className="with-hint">
                <label htmlFor="claim-recipient" className="meta-txt">Recipient address</label>
                <Hint label="About the recipient">Leave empty to use the connected wallet.</Hint>
              </div>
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
            {canSignClaims && (
            <div className="field-group">
              <div className="with-hint">
                <label htmlFor="claim-relayer" className="meta-txt">Relayer wallet</label>
                <Hint label="About the relayer">
                    Only this address can submit the voucher.
                    {raise.launcherKind === "openfour" && " The voucher covers your token share. Claim your returned quote yourself."}
                  </Hint>
              </div>
              <input
                id="claim-relayer"
                type="text"
                className="input num"
                placeholder="0x..."
                value={relayerInput}
                onChange={(e) => setRelayerInput(e.target.value)}
                disabled={!isLaunched}
              />
            </div>
            )}
          </div>

          <StealthRecipientControl label="share" onSelectRecipient={(addr) => setRecipient(addr)} />

          {!canSignClaims && (
            <p className="meta-txt" data-testid="legacy-signed-claim-note">
              {LEGACY_SIGNED_CLAIM_NOTE}
            </p>
          )}

          {canSignClaims && (
          <>
          <div className="row-wrap">
            <HintButton
              type="button"
              className="btn btn--secondary btn--sm"
              reason={shareHint}
              onClick={handleSignVoucher}
            >
              <FileSignature size={14} aria-hidden="true" />
              <span>Sign EIP-712 claim voucher</span>
            </HintButton>
          </div>

          <div className="field-group">
            <div className="with-hint">
              <label htmlFor="claim-voucher" className="meta-txt">EIP-712 relay voucher JSON</label>
              <Hint label="About the voucher">Sign one above, or paste one from another wallet.</Hint>
            </div>
            <textarea
              id="claim-voucher"
              rows={4}
              className="input num"
              placeholder='{"contributor":"0x...","recipient":"0x...","relayer":"0x...","deadline":"...","signature":"0x..."}'
              value={voucherJson}
              onChange={(e) => setVoucherJson(e.target.value)}
              disabled={!isLaunched}
            />
            <div>
              <HintButton
                type="button"
                className="btn btn--secondary btn--sm"
                reason={walletHint(busy, walletClient) || (!isLaunched && "Wait for launch before relaying a claim.")
                  || (!voucherJson.trim() && "Sign or paste a share voucher before relaying it.")}
                onClick={handleRelayVoucher}
              >
                Relay claimToWithSig
              </HintButton>
            </div>
          </div>
          </>
          )}
        </div>
      </details>

      <PayoutCheck raise={raise} kind="share" lastHash={lastHash} />
      {status && (
        <div className="stack-xs">
          <p className="meta-txt" role="status">{status}</p>
          {lastHash && (
            <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="accent-link meta-txt raise-mono">
              View transaction {lastHash}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
