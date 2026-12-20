import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Rocket } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { decodeEventLog, isAddress, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  OPENFOUR_CORE_ADDRESS,
  OPENFOUR_FACTORY_ABI,
  OPENFOUR_FACTORY_ADDRESS,
  OPENFOUR_QUOTE_ADAPTER_ADDRESS,
  OPENFOUR_TEMPLATE,
} from "../lib/openfour";
import { addressUrl } from "../lib/contracts";
import { parseUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { formatDuration, validateRaiseForm, walletLimitWarning } from "../lib/raise-form-validation";
import { ConnectPrompt } from "./ConnectPrompt";
import { waitForSuccess } from "../lib/wait-for-success";

const FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: "name", label: "Token name" },
  { name: "symbol", label: "Token symbol" },
  { name: "minRaise", label: "Minimum to launch (WBNB)" },
  { name: "hardCap", label: "Maximum raise (WBNB)" },
  { name: "walletCap", label: "Per-wallet limit (WBNB)" },
  { name: "saleDuration", label: "Open for (seconds)" },
  { name: "auditor", label: "Auditor address (optional)", wide: true },
  { name: "creatorBps", label: "Creator share (basis points, 0 for none)" },
  { name: "vestingDuration", label: "Creator share vesting (seconds, 0 for none)" },
];

/**
 * The create form for the Four.meme target. It builds an OpenFour raise through our own factory on the OpenFour fork:
 * the token preset, supply and sale amount are fixed (they come from the token the fork's own smoke script made), and the
 * token itself is created later, by `launch`, with a signature from the fork's Core signer.
 */
export function CreateOpenFour() {
  const navigate = useNavigate();
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [form, setForm] = useState<Record<string, string>>({
    name: "CipherRaise OpenFour",
    symbol: "CROF",
    minRaise: "0.002",
    hardCap: "0.01",
    walletCap: "0.004",
    saleDuration: "300",
    auditor: zeroAddress,
    creatorBps: "0",
    vestingDuration: "0",
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  // The shared validator also checks fields this form does not have; give those a valid stand-in.
  const errors = validateRaiseForm({
    ...form,
    salt: `0x${"1".repeat(64)}`,
    quoteAdapter: OPENFOUR_QUOTE_ADAPTER_ADDRESS,
    vaultFactory: "",
  });
  const warning = !errors.walletCap ? walletLimitWarning(form) : null;
  const ready = FIELDS.every((f) => !errors[f.name]);

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!walletClient || !publicClient || !address) {
      setStatus("Connect your BSC Testnet wallet first.");
      return;
    }
    setSubmitted(true);
    if (!ready) {
      setStatus("Some fields need attention before this can be deployed. They are marked below.");
      return;
    }
    if (!isAddress(form.auditor.trim() || zeroAddress)) {
      setStatus("The auditor must be a valid EVM address, or left empty.");
      return;
    }
    setBusy(true);
    try {
      setStatus("Submitting create() on the OpenFour launcher factory...");
      const hash = await walletClient.writeContract({
        address: OPENFOUR_FACTORY_ADDRESS,
        abi: OPENFOUR_FACTORY_ABI,
        functionName: "create",
        args: [
          {
            name: form.name.trim(),
            symbol: form.symbol.trim(),
            meta: OPENFOUR_TEMPLATE.tokenUri,
            minRaise: parseUnits6(form.minRaise),
            hardCap: parseUnits6(form.hardCap),
            walletCap: parseUnits6(form.walletCap),
            saleDuration: Number(form.saleDuration),
            quoteAdapter: OPENFOUR_QUOTE_ADAPTER_ADDRESS,
            auditor: (form.auditor.trim() || zeroAddress) as `0x${string}`,
            creatorBps: Number(form.creatorBps.trim() || "0"),
            vestingDuration: Number(form.vestingDuration.trim() || "0"),
            presetId: OPENFOUR_TEMPLATE.presetId,
            maxSupply: OPENFOUR_TEMPLATE.maxSupply,
            saleAmount: OPENFOUR_TEMPLATE.saleAmount,
            paramsHash: OPENFOUR_TEMPLATE.paramsHash,
          },
        ],
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      const receipt = await waitForSuccess(publicClient, hash);
      let created: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== OPENFOUR_FACTORY_ADDRESS.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({ abi: OPENFOUR_FACTORY_ABI, data: log.data, topics: log.topics });
          if (decoded.eventName === "OpenFourLauncherCreated") created = decoded.args.launcher;
        } catch {
          // not the factory's creation event
        }
      }
      if (created) navigate(`/raise/${created}`);
      else
        setStatus(
          `The raise was created in transaction ${hash}, but its address could not be read from the receipt. Open the transaction on BscScan, copy the launcher address, and paste it into Find a raise (press /).`,
        );
    } catch (err) {
      setStatus(describeError(err, "Failed to create the raise"));
    } finally {
      setBusy(false);
    }
  };

  const duration = Number(form.saleDuration);
  return (
    <form className="wb-layout" onSubmit={handleSubmit} data-testid="create-openfour-form">
      <div className="wb-main">
        <section className="wb-section" aria-labelledby="create-of-note">
          <header className="wb-section__head">
            <div>
              <h2 id="create-of-note" className="wb-section__title">
                Four.meme (OpenFour) target
              </h2>
              <p className="meta-txt" data-testid="openfour-note">
                This raises on the same confidential contract code, then launches a token on <strong>our own fork of OpenFour</strong> on
                BSC Testnet, not on OpenFour&apos;s production deployment. The launch needs a signature from the fork&apos;s Core signer, which is
                the CipherRaise deployer, so only that key&apos;s holder can finish the raise. There is no tax vault and no pool at launch: the raise buys the whole
                sale amount on the fork&apos;s bonding curve, which sells the curve out so the token can migrate. The Core hands back about 1% of the budget, and the launcher
                returns it to contributors as encrypted quote that each of them claims with a second call.
                Contribution amounts are encrypted; wallet addresses, timing and the revealed total are public. Contributors put in WBNB: the
                page deposits your BNB into WBNB for you in step 1.
              </p>
            </div>
          </header>
          <div className="wb-fields">
            {FIELDS.map((f) => {
              const error = touched[f.name] || submitted ? errors[f.name] : undefined;
              const hint =
                f.name === "saleDuration" && !errors.saleDuration
                  ? `That is ${formatDuration(duration)}.`
                  : f.name === "walletCap" && !error
                    ? warning
                    : null;
              return (
                <div key={f.name} className={`field-group${f.wide ? " wb-field--wide" : ""}`}>
                  <label htmlFor={`create-of-${f.name}`} className="label-txt">
                    {f.label}
                  </label>
                  <input
                    id={`create-of-${f.name}`}
                    type="text"
                    className="input num"
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                    onBlur={() => setTouched((t) => ({ ...t, [f.name]: true }))}
                    aria-invalid={error ? true : undefined}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {(error || hint) && <p className={`meta-txt${error ? " err-txt" : ""}`}>{error ?? hint}</p>}
                </div>
              );
            })}
          </div>
          <p className="meta-txt">
            Fixed by this form and committed into the raise when it is created: preset {OPENFOUR_TEMPLATE.presetId.toString()}, the quote asset WBNB, the supply, the sale amount and the hash of the preset blobs, all taken from the
            token the fork&apos;s smoke script made. Core:{" "}
            <a className="accent-link" href={addressUrl(OPENFOUR_CORE_ADDRESS)} target="_blank" rel="noreferrer">
              {OPENFOUR_CORE_ADDRESS.slice(0, 8)}…{OPENFOUR_CORE_ADDRESS.slice(-4)}
            </a>
            .
          </p>
        </section>
      </div>

      <aside className="wb-rail" aria-label="Summary and deploy">
        <section className="raise-card" data-testid="create-summary">
          <h2 className="raise-card__title">Your raise</h2>
          <div className="raise-card__body stack-md">
            <p className="wb-summary__name">
              {form.name.trim() || "Unnamed token"} <span className="meta-txt">({form.symbol.trim() || "SYMBOL"})</span>
            </p>
            <ConnectPrompt>Connect a BSC Testnet wallet to deploy. You can fill in the form first.</ConnectPrompt>
            <button type="submit" className="btn btn--primary" disabled={busy || !address}>
              <Rocket size={14} aria-hidden="true" />
              <span>{busy ? "Creating raise" : "Deploy on OpenFour fork"}</span>
            </button>
            {status && (
              <p className="meta-txt" role="status">
                {status}
              </p>
            )}
          </div>
        </section>
      </aside>
    </form>
  );
}
