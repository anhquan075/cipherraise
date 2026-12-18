import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Send, FileSignature, ExternalLink } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { BSC_TESTNET_CHAIN_ID, VAULT_ABI, addressUrl, shortHex, txUrl } from "../lib/contracts";
import { formatUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";

interface VaultState {
  version: string;
  description: string;
  vaultType: string;
  vaultSchemaDesc: string;
  methods: string[];
  totalRevenueSynced: bigint;
  accRevenuePerUnit: bigint;
}

export function VaultPanel({ taxVault, quoteSymbol }: { taxVault: Address; quoteSymbol: string }) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [vaultState, setVaultState] = useState<VaultState | null>(null);
  const [recipient, setRecipient] = useState("");
  const [feeBps, setFeeBps] = useState("200");
  const [voucherJson, setVoucherJson] = useState("");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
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
  }, [refreshVault]);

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
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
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
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      await refreshVault();
      setStatus(`Encrypted c${quoteSymbol} tax dividends sent to ${dest}.`);
    } catch (err) {
      setStatus(describeError(err, "Vault claim reverted"));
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
    const bpsNum = Number(feeBps);
    if (!Number.isInteger(bpsNum) || bpsNum < 0 || bpsNum > 500) {
      setStatus("Relayer tip must be between 0 and 500 bps.");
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
        domain: {
          name: "CipherRaiseTaxVault",
          version: "1",
          chainId: BSC_TESTNET_CHAIN_ID,
          verifyingContract: taxVault,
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
      setVoucherJson(
        JSON.stringify(
          { contributor: address, recipient: dest, relayerFeeBps: bpsNum, deadline: deadline.toString(), signature },
          null,
          2
        )
      );
      setStatus("Signed CrowdTaxVault EIP-712 claim voucher.");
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
        relayerFeeBps: number;
        deadline: string;
        signature: Hex;
      };
      const hash = await walletClient.writeContract({
        address: taxVault,
        abi: VAULT_ABI,
        functionName: "claimToWithSig",
        args: [parsed.contributor, parsed.recipient, parsed.relayerFeeBps, BigInt(parsed.deadline), parsed.signature],
        account: address,
        chain: bscTestnet,
        gas: 4_000_000n,
      });
      setLastHash(hash);
      await publicClient.waitForTransactionReceipt({ hash });
      await refreshVault();
      setStatus("Relayed vault tax dividend claim succeeded cleanly.");
    } catch (err) {
      setStatus(describeError(err, "Relayed vault claim reverted"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-md" data-testid="vault-panel">
      {vaultState && (
        <div className="vault-figure">
          <div className="row-between">
            <span className="label-txt">Synced c{quoteSymbol}</span>
            <button type="button" className="btn btn--ghost btn--sm" onClick={refreshVault} aria-label="Refresh vault">
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          </div>
          <span className="vault-figure__num num">{formatUnits6(vaultState.totalRevenueSynced)}</span>
        </div>
      )}

      <a href={addressUrl(taxVault)} target="_blank" rel="noreferrer" className="accent-link meta-txt raise-mono row-wrap">
        <span>CrowdTaxVault {shortHex(taxVault)}</span>
        <ExternalLink size={12} aria-hidden="true" />
      </a>

      <div className="row-wrap">
        <button type="button" className="btn btn--primary" disabled={busy || !address} onClick={handleClaimTax}>
          <Send size={14} aria-hidden="true" />
          <span>Claim dividends</span>
        </button>
        <button type="button" className="btn btn--secondary" disabled={busy || !address} onClick={handleSync}>
          Sync revenue
        </button>
      </div>

      <details className="advanced">
        <summary>Another address, voucher or details</summary>
        <div className="stack-md advanced__body">
          {vaultState && (
            <div className="stack-sm">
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
            <div className="field-group">
              <label htmlFor="vault-fee" className="meta-txt">
                Relayer tip (bps, 0 to 500)
              </label>
              <input
                id="vault-fee"
                type="number"
                min={0}
                max={500}
                className="input num"
                value={feeBps}
                onChange={(e) => setFeeBps(e.target.value)}
              />
            </div>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busy || !address}
              onClick={handleSignTaxVoucher}
            >
              <FileSignature size={14} aria-hidden="true" />
              <span>Sign EIP-712 vault claim</span>
            </button>
          </div>

          {voucherJson && (
            <div className="field-group">
              <textarea
                rows={4}
                className="input num"
                value={voucherJson}
                onChange={(e) => setVoucherJson(e.target.value)}
                aria-label="Vault EIP-712 claim voucher JSON"
              />
              <div>
                <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !address} onClick={handleRelayTaxVoucher}>
                  Relay vault claimToWithSig
                </button>
              </div>
            </div>
          )}
        </div>
      </details>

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
