import { useState } from "react";
import { createWalletClient, isAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { Eye, KeyRound, Upload } from "lucide-react";
import { BSC_TESTNET_RPC, CQUOTE_ABI } from "../lib/contracts";
import { createDynamicRpcTransport } from "../lib/nym-transport";
import { decryptStealthKeystore, type EncryptedStealthKeystore } from "../lib/stealth";
import { decryptUserHandle, formatUnits6 } from "../lib/zama";
import { usePublicClient } from "wagmi";
import { describeError } from "../lib/friendly-error";
import { Hint } from "./HintButton";

/**
 * In-app local-signer stealth balance viewer on `/wallet`.
 * Decrypts a user-supplied PBKDF2+AES-GCM keystore strictly in memory (never written to
 * localStorage/IndexedDB), derives a viem LocalAccount solely to sign the Zama user-decrypt
 * permit, and displays the encrypted ERC-7984 balance.
 */
export function StealthBalanceViewer({ defaultToken }: { defaultToken: Address | null }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const [keystoreText, setKeystoreText] = useState("");
  const [fileName, setFileName] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<{ address: Address; display: string } | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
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
    <section className="wb-section stack-md" aria-labelledby="stealth-viewer-title" data-testid="stealth-balance-viewer">
      <div className="row-between">
        <h2 id="stealth-viewer-title" className="wb-section__title row-wrap">
          <KeyRound size={18} aria-hidden="true" />
          <span>Stealth balance viewer</span>
        </h2>
        <span className="meta-txt with-hint">
          Key stays in memory
          <Hint label="About the stealth balance viewer">
            Load a CipherRaise stealth keystore to read its private balance without importing the key into MetaMask. The unlocked key exists
            only in memory for this call.
          </Hint>
        </span>
      </div>

      <div className="row-wrap">
        <label className="btn btn--secondary btn--sm" style={{ cursor: "pointer" }}>
          <Upload size={14} aria-hidden="true" />
          <span>Choose keystore JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
        </label>
        <span className="meta-txt">{fileName || "No file chosen"}</span>
      </div>

      <div className="field-group">
        <label htmlFor="stealth-keystore-json" className="label-txt">
          Or paste keystore JSON
        </label>
        <textarea
          id="stealth-keystore-json"
          className="input num"
          rows={3}
          style={{ minHeight: "88px", resize: "vertical", paddingBlock: "var(--space-sm)" }}
          value={keystoreText}
          onChange={(e) => {
            setKeystoreText(e.target.value);
            if (!e.target.value) setFileName("");
          }}
          placeholder='{"version":1,"cipher":"AES-256-GCM",...}'
          spellCheck={false}
        />
      </div>

      <div className="wb-fields">
        <div className="field-group">
          <label htmlFor="stealth-passphrase" className="label-txt">
            Passphrase
          </label>
          <input
            id="stealth-passphrase"
            type="password"
            className="input"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Keystore passphrase"
            autoComplete="current-password"
          />
        </div>
        <div className="field-group">
          <div className="with-hint">
            <label htmlFor="stealth-token" className="label-txt">
              Confidential token (optional)
            </label>
            <Hint label="About the token">Leave empty to use the asset selected above.</Hint>
          </div>
          <input
            id="stealth-token"
            type="text"
            className="input num"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={defaultToken ?? "0x..."}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="row-wrap">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={busy || !keystoreText.trim() || !passphrase}
          onClick={() => void handleDecrypt()}
        >
          <Eye size={14} aria-hidden="true" />
          <span>{busy ? "Decrypting…" : "Unlock & decrypt balance"}</span>
        </button>
        {status && <p className="meta-txt" role="status">{status}</p>}
      </div>

      {result && (
        <div className="notice-band stack-xs">
          <p className="meta-txt num">
            Stealth <strong>{result.address}</strong> balance: <strong>{result.display}</strong> (6 decimals)
          </p>
        </div>
      )}

      <details className="advanced">
        <summary>How to move or unwrap from a stealth address</summary>
        <div className="advanced__body">
          <p className="meta-txt">
            ERC-7984 transfers and unwraps require gas on the stealth address. To avoid linking your main wallet to the
            stealth address on-chain, fund it with tBNB from an independent source, then import the private key from your
            decrypted keystore into a dedicated testnet wallet profile.
          </p>
        </div>
      </details>
    </section>
  );
}
