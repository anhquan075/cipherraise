import { useState } from "react";
import { Download, KeyRound, ShieldAlert } from "lucide-react";
import type { Address } from "viem";
import {
  deriveStealthAddress,
  encryptStealthKeystore,
  generateStealthMetaKeys,
  type EncryptedStealthKeystore,
} from "../lib/stealth";

interface Props {
  label: string;
  onSelectRecipient: (address: Address) => void;
}

/**
 * Shared ERC-5564 stealth recipient picker.
 * Never persists raw private keys in localStorage/IndexedDB; requires downloading a
 * passphrase-encrypted WebCrypto PBKDF2+AES-GCM keystore before applying the address.
 */
export function StealthRecipientControl({ label, onSelectRecipient }: Props) {
  const [passphrase, setPassphrase] = useState("");
  const [keystore, setKeystore] = useState<EncryptedStealthKeystore | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    setError("");
    setDownloaded(false);
    setBusy(true);
    try {
      const meta = generateStealthMetaKeys();
      const derived = deriveStealthAddress(meta);
      const encrypted = await encryptStealthKeystore(derived, passphrase);
      setKeystore(encrypted);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate stealth recipient");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAndUse = () => {
    if (!keystore) return;
    const blob = new Blob([JSON.stringify(keystore, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cipherraise-stealth-${keystore.stealthAddress.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDownloaded(true);
    onSelectRecipient(keystore.stealthAddress);
  };

  return (
    <details className="advanced">
      <summary>
        <KeyRound size={14} style={{ display: "inline", marginRight: 6 }} />
        Generate fresh stealth {label} address
      </summary>
      <div className="advanced__body stack-sm">
        <p className="meta-txt">
          Derives a fresh secp256k1 address in memory and encrypts its private key with WebCrypto PBKDF2 + AES-GCM.
          Nothing is stored in browser storage.
        </p>
        <div className="notice-band notice-band--warn" role="note">
          <p className="meta-txt">
            <ShieldAlert size={14} aria-hidden="true" style={{ display: "inline", marginRight: 6, verticalAlign: "-2px" }} />
            <strong>Honest boundary:</strong> the on-chain <code>Claimed</code> event still links your contributor wallet to
            this recipient. Use it to avoid reusing your main wallet post-claim. Moving or unwrapping tokens later requires
            funding this stealth address with tBNB from an independent source.
          </p>
        </div>
        <label className="field-group meta-txt">
          Keystore passphrase (min 8 chars)
          <input
            type="password"
            className="input"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Used only to encrypt the downloaded file"
            autoComplete="new-password"
          />
        </label>
        <div className="row-wrap">
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy || passphrase.trim().length < 8} onClick={() => void handleGenerate()}>
            {busy ? "Generating…" : "Generate encrypted stealth key"}
          </button>
          {keystore && (
            <button type="button" className="btn btn--primary btn--sm" onClick={handleDownloadAndUse}>
              <Download size={14} aria-hidden="true" />
              <span>Download keystore &amp; use address</span>
            </button>
          )}
        </div>
        {keystore && (
          <p className="meta-txt num">
            Address: <strong>{keystore.stealthAddress}</strong> {downloaded ? "— keystore downloaded & selected." : "— download required before use."}
          </p>
        )}
        {error && <p className="meta-txt" role="alert">{error}</p>}
      </div>
    </details>
  );
}
