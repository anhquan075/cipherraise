import { Hint, HintButton, walletHint } from "./HintButton";
import { useCallback, useEffect, useState } from "react";
import { PayoutCheck } from "./PayoutCheck";
import { StealthRecipientControl } from "./StealthRecipientControl";
import type { RaiseSnapshot } from "./RaiseStatus";
import { RefreshCw, Send, FileSignature, ExternalLink } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { BSC_TESTNET_CHAIN_ID, VAULT_ABI, addressUrl, shortHex, txUrl } from "../lib/contracts";
import { formatUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { waitForRaiseTx } from "../lib/raise-receipts";
import { claimTypedData } from "../lib/claim-typed-data";
import { LEGACY_SIGNED_CLAIM_NOTE, VAULT_BOUND_RELAYER_MAJOR, majorVersion } from "../lib/contract-version";

interface VaultState {
  version: string;
  description: string;
  vaultType: string;
  vaultSchemaDesc: string;
  methods: string[];
  totalRevenueSynced: bigint;
  accRevenuePerUnit: bigint;
}

export function VaultPanel({ raise }: { raise: RaiseSnapshot }) {
  const { taxVault, quoteSymbol } = raise;
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [vaultState, setVaultState] = useState<VaultState | null>(null);
  // Signed claims that name a relayer exist from vault v2; until the version is read, none is offered.
  const canSignClaims = vaultState !== null && majorVersion(vaultState.version) >= VAULT_BOUND_RELAYER_MAJOR;
  const [recipient, setRecipient] = useState("");
  const [relayerInput, setRelayerInput] = useState("");
  const [voucherJson, setVoucherJson] = useState("");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [claimHash, setClaimHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hasVault = taxVault !== "0x0000000000000000000000000000000000000000";

  const refreshVault = useCallback(async () => {
    if (!publicClient || !hasVault) return;
    try {
      const [version, description, schema, totalRevenueSynced, accRevenuePerUnit] = await Promise.all([
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "version" }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "description" }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "vaultUISchema" }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "totalRevenueSynced" }),
        publicClient.readContract({ address: taxVault, abi: VAULT_ABI, functionName: "accRevenuePerUnit" }),
      ]);
      const typedSchema = schema as {
        vaultType: string;
        description: string;
        methods: Array<{ name: string }>;
      };
      setVaultState({
        version,
        description,
        vaultType: typedSchema.vaultType,
        vaultSchemaDesc: typedSchema.description,
        methods: typedSchema.methods.map((m) => m.name),
        totalRevenueSynced,
        accRevenuePerUnit,
      });
    } catch (err) {
      setStatus(describeError(err, "Failed to load CrowdTaxVault"));
    }
  }, [publicClient, hasVault, taxVault]);

  useEffect(() => {
    void refreshVault();
    // The page reloads the raise after each of its own claims.
  }, [refreshVault, raise]);

  if (!hasVault) {
    return (
      <div className="stack-xs" data-testid="vault-panel">
        <p className="meta-txt">CrowdTaxVault appears once the launch completes.</p>
      </div>
    );
  }

  const handleSync = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    setStatus("Flushing TaxProcessorV2 dispatch and wrapping new tax revenue...");
    try {
      const hash = await walletClient.writeContract({
        address: taxVault,
        abi: VAULT_ABI,
        functionName: "syncRevenue",
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "sync", hash));
      await refreshVault();
      setStatus("Synced vault revenue cleanly.");
    } catch (err) {
      setStatus(describeError(err, "syncRevenue failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleClaimTax = async () => {
    if (!walletClient || !publicClient || !address) return;
    const dest = recipient.trim() || address;
    if (!isAddress(dest)) {
      setStatus("Enter a valid dividend recipient address.");
      return;
    }
    setBusy(true);
    setStatus(`Claiming confidential c${quoteSymbol} tax dividends to ${dest}...`);
    try {
      const hash = await walletClient.writeContract({
        address: taxVault,
        abi: VAULT_ABI,
        functionName: dest === address ? "claim" : "claimTo",
        args: dest === address ? [] : [dest],
        account: address,
        chain: bscTestnet,
        gas: 3_500_000n,
      });
      setLastHash(null);
      const confirmed = await waitForRaiseTx(publicClient, raise.address, address, "dividend", hash);
      setLastHash(confirmed);
      await refreshVault();
      setClaimHash(confirmed);
      setStatus(`Dividend claim confirmed for ${dest}. The receipt does not show the amount.`);
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the dividend claim"));
    } finally {
      setBusy(false);
    }
  };

  const handleSignTaxVoucher = async () => {
    if (!walletClient || !publicClient || !address) return;
    const dest = recipient.trim() || address;
    if (!isAddress(dest)) {
      setStatus("Enter a valid recipient address.");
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
        address: taxVault,
        abi: VAULT_ABI,
        functionName: "claimNonces",
        args: [address],
      });
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const signature = await walletClient.signTypedData({
        account: address,
        ...claimTypedData({
          kind: "vault",
          chainId: BSC_TESTNET_CHAIN_ID,
          verifyingContract: taxVault,
          contributor: address,
          recipient: dest,
          relayer,
          nonce,
          deadline,
        }),
      });
      setVoucherJson(
        JSON.stringify(
          { contributor: address, recipient: dest, relayer, deadline: deadline.toString(), signature },
          null,
          2
        )
      );
      setStatus(`Signed CrowdTaxVault EIP-712 claim voucher. Only ${relayer} can submit it, and that wallet pays the gas.`);
    } catch (err) {
      setStatus(describeError(err, "Vault signature failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleRelayTaxVoucher = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(voucherJson) as {
        contributor: Address;
        recipient: Address;
        relayer: Address;
        deadline: string;
        signature: Hex;
      };
      if (parsed.relayer.toLowerCase() !== address.toLowerCase()) {
        setStatus(`This voucher can only be submitted by ${parsed.relayer}. Connect that wallet to relay it.`);
        return;
      }
      const hash = await walletClient.writeContract({
        address: taxVault,
        abi: VAULT_ABI,
        functionName: "claimToWithSig",
        args: [parsed.contributor, parsed.recipient, parsed.relayer, BigInt(parsed.deadline), parsed.signature],
        account: address,
        chain: bscTestnet,
        gas: 4_000_000n,
      });
      setLastHash(null);
      const confirmed = await waitForRaiseTx(publicClient, raise.address, address, "relayDividend", hash);
      setLastHash(confirmed);
      await refreshVault();
      setClaimHash(confirmed);
      setStatus("Relayed dividend claim confirmed. Share this transaction hash with the contributor.");
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the relayed dividend claim"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-md" data-testid="vault-panel">
      <div className="claim-actions">
        <div className="vault-figure">
          {vaultState && (
            <>
              <div className="row-wrap">
                <span className="label-txt">Synced c{quoteSymbol}</span>
                <HintButton reason={null} type="button" className="btn btn--ghost btn--sm" onClick={refreshVault} aria-label="Refresh vault">
                  <RefreshCw size={14} aria-hidden="true" />
                </HintButton>
              </div>
              <span className="vault-figure__num num">{formatUnits6(vaultState.totalRevenueSynced)}</span>
            </>
          )}
          <a href={addressUrl(taxVault)} target="_blank" rel="noreferrer" className="accent-link meta-txt raise-mono row-wrap">
            <span>CrowdTaxVault {shortHex(taxVault)}</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
        <div className="row-wrap vault-actions">
          <HintButton type="button" className="btn btn--primary" reason={walletHint(busy, address)} onClick={handleClaimTax}>
            <Send size={14} aria-hidden="true" />
            <span>Claim dividends</span>
          </HintButton>
          <HintButton type="button" className="btn btn--secondary" reason={walletHint(busy, address)} onClick={handleSync}>
            Sync revenue
          </HintButton>
        </div>
      </div>

      <PayoutCheck raise={raise} kind="dividend" lastHash={claimHash} />
      <details className="advanced">
        <summary>Another address, voucher or details</summary>
        <div className="stack-md advanced__body">
          {vaultState && (
            <div className="vault-details">
              <p className="meta-txt">{vaultState.description}</p>
              <div className="stack-xs">
                <span className="label-txt">Vault type</span>
                <span className="num">
                  {vaultState.vaultType} ({vaultState.version})
                </span>
              </div>
              <div className="stack-xs">
                <span className="label-txt">vaultUISchema methods</span>
                <span className="meta-txt num">{vaultState.methods.join(", ")}</span>
              </div>
            </div>
          )}

          <div className="grid-2">
            <div className="field-group">
              <label htmlFor="vault-recipient" className="meta-txt">
                Dividend recipient address
              </label>
              <input
                id="vault-recipient"
                type="text"
                className="input num"
                placeholder={address ?? "0x..."}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </div>
            {canSignClaims && (
            <div className="field-group">
              <div className="with-hint">
                <label htmlFor="vault-relayer" className="meta-txt">Relayer wallet</label>
                <Hint label="About the relayer">Only this address can submit the voucher.</Hint>
              </div>
              <input
                id="vault-relayer"
                type="text"
                className="input num"
                placeholder="0x..."
                value={relayerInput}
                onChange={(e) => setRelayerInput(e.target.value)}
              />
            </div>
            )}
          </div>

          <StealthRecipientControl label="dividend" onSelectRecipient={(addr) => setRecipient(addr)} />

          {vaultState && !canSignClaims && (
            <p className="meta-txt" data-testid="legacy-vault-signed-claim-note">
              {LEGACY_SIGNED_CLAIM_NOTE}
            </p>
          )}

          {canSignClaims && (
          <>
          <div className="row-wrap">
            <HintButton
              type="button"
              className="btn btn--secondary btn--sm"
              reason={walletHint(busy, address)}
              onClick={handleSignTaxVoucher}
            >
              <FileSignature size={14} aria-hidden="true" />
              <span>Sign EIP-712 vault claim</span>
            </HintButton>
          </div>

          <div className="field-group">
            <textarea
              rows={4}
              className="input num"
              value={voucherJson}
              placeholder="Paste a voucher a contributor signed for you, or sign your own above"
              onChange={(e) => setVoucherJson(e.target.value)}
              aria-label="Vault EIP-712 claim voucher JSON"
            />
            <div>
              <HintButton
                type="button"
                className="btn btn--secondary btn--sm"
                reason={walletHint(busy, address) || (!voucherJson.trim() && "Sign or paste a dividend voucher before relaying it.")}
                onClick={handleRelayTaxVoucher}
              >
                Relay vault claimToWithSig
              </HintButton>
            </div>
          </div>
          </>
          )}
        </div>
      </details>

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
