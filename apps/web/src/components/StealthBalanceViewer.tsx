import { useState } from "react";
import { createWalletClient, isAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { Eye, KeyRound } from "lucide-react";
import { BSC_TESTNET_RPC, CQUOTE_ABI } from "../lib/contracts";
import { createDynamicRpcTransport } from "../lib/nym-transport";
import { decryptStealthKeystore, type EncryptedStealthKeystore } from "../lib/stealth";
import { decryptUserHandle, formatUnits6 } from "../lib/zama";
import { usePublicClient } from "wagmi";
import { describeError } from "../lib/friendly-error";

/**
 * In-app local-signer stealth balance viewer on `/wallet`.
 * Decrypts a user-supplied PBKDF2+AES-GCM keystore strictly in memory (never written to
 * localStorage/IndexedDB), derives a viem LocalAccount solely to sign the Zama user-decrypt
 * permit, and displays the encrypted ERC-7984 balance.
 */
export function StealthBalanceViewer({ defaultToken }: { defaultToken: Address | null }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const [keystoreText, setKeystoreText] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<{ address: Address; display: string } | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setKeystoreText(await file.text());
    setResult(null);
    setStatus("");
  };

  const handleDecrypt = async () => {
    if (!publicClient) return;
    const token = (tokenInput.trim() || defaultToken || "") as Address;
    if (!isAddress(token)) {
      setStatus("Enter a valid confidential token address (cTOKEN or cQUOTE).");
      return;
    }
    setBusy(true);
    setResult(null);
    setStatus("Unlocking keystore in memory and requesting Zama balance decryption...");
    let privKey: `0x${string}` | null = null;
    try {
      const parsed = JSON.parse(keystoreText) as EncryptedStealthKeystore;
      const unlocked = await decryptStealthKeystore(parsed, passphrase);
      privKey = unlocked.stealthPrivKey;
      const account = privateKeyToAccount(privKey);
      const localWallet = createWalletClient({
        account,
        chain: bscTestnet,
        transport: createDynamicRpcTransport(BSC_TESTNET_RPC),
      });
      const handle = await publicClient.readContract({
        address: token,
        abi: CQUOTE_ABI,
        functionName: "confidentialBalanceOf",
        args: [account.address],
      });
      const units = await decryptUserHandle({
        publicClient,
        walletClient: localWallet,
        handle,
        contractAddress: token,
      });
      setResult({ address: account.address, display: formatUnits6(units) });
      setStatus("Stealth balance decrypted in memory. The private key was not persisted.");
    } catch (err) {
      setStatus(describeError(err, "Could not unlock keystore or decrypt balance"));
    } finally {
      privKey = null;
      void privKey;
      setBusy(false);
    }
  };

  return (
    <section className="raise-card stack-sm" data-testid="stealth-balance-viewer">
      <h2 className="raise-card__title">
        <KeyRound size={15} style={{ display: "inline", marginRight: 6 }} />
        Stealth balance viewer (in-memory)
      </h2>
      <div className="raise-card__body stack-sm">
        <p className="meta-txt">
          Load a CipherRaise encrypted stealth keystore JSON to read its private ERC-7984 balance here without importing
          the key into MetaMask. Unlocked keys exist only in memory for this call.
        </p>
        <label className="field-group meta-txt">
          Keystore JSON file
          <input type="file" accept=".json,application/json" onChange={(e) => void handleFile(e.target.files?.[0])} />
        </label>
        <label className="field-group meta-txt">
          Or paste keystore JSON
          <textarea className="input num" rows={3} value={keystoreText} onChange={(e) => setKeystoreText(e.target.value)} placeholder='{"version":1,"cipher":"AES-256-GCM",...}' />
        </label>
        <div className="grid-2">
          <label className="field-group meta-txt">
            Passphrase
            <input type="password" className="input" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="current-password" />
          </label>
          <label className="field-group meta-txt">
            Confidential token (defaults to active asset)
            <input type="text" className="input num" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} placeholder={defaultToken ?? "0x..."} />
          </label>
        </div>
        <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !keystoreText.trim() || !passphrase} onClick={() => void handleDecrypt()}>
          <Eye size={14} /> {busy ? "Decrypting…" : "Unlock & decrypt balance"}
        </button>
        {result && (
          <p className="meta-txt num">
            Stealth <strong>{result.address}</strong> balance: <strong>{result.display}</strong> (6 decimals)
          </p>
        )}
        {status && <p className="meta-txt" role="status">{status}</p>}
        <details className="advanced">
          <summary>How to move or unwrap from a stealth address</summary>
          <p className="meta-txt">
            ERC-7984 transfers and unwraps require gas on the stealth address. To avoid linking your main wallet to the
            stealth address on-chain, fund it with tBNB from an independent source, then import the private key from your
            decrypted keystore into a dedicated testnet wallet profile.
          </p>
        </details>
      </div>
    </section>
  );
}
