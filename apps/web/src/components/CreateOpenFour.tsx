import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, GitBranch, Lock, Rocket, TrendingUp } from "lucide-react";
import { MotionCollapse } from "./MotionSwap";
import { RaiseVisualPreview } from "./RaiseVisualPreview";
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

const CORE_FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: "name", label: "Token name" },
  { name: "symbol", label: "Token symbol" },
  { name: "minRaise", label: "Minimum to launch (WBNB)" },
  { name: "hardCap", label: "Maximum raise (WBNB)" },
  { name: "walletCap", label: "Per-wallet limit (WBNB)" },
  { name: "saleDuration", label: "Open for (seconds)" },
];

const ADV_FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: "auditor", label: "Auditor address (optional)", wide: true },
  { name: "creatorBps", label: "Creator share (basis points, 0 for none)" },
  { name: "vestingDuration", label: "Creator share vesting (seconds, 0 for none)" },
];

const FIELDS = [...CORE_FIELDS, ...ADV_FIELDS];

const OF_PRESETS = [
  { label: "Micro demo (0.01 BNB)", minRaise: "0.002", hardCap: "0.01", walletCap: "0.004" },
  { label: "Standard (0.05 BNB)", minRaise: "0.01", hardCap: "0.05", walletCap: "0.02" },
  { label: "Large (0.2 BNB)", minRaise: "0.05", hardCap: "0.2", walletCap: "0.08" },
] as const;

const OF_DURATIONS = [
  { label: "5m", value: "300" },
  { label: "15m", value: "900" },
  { label: "1h", value: "3600" },
] as const;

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
  const [showAdvanced, setShowAdvanced] = useState(false);

  // The shared validator also checks fields this form does not have; give those a valid stand-in.
  const errors = validateRaiseForm({
    ...form,
    salt: `0x${"1".repeat(64)}`,
    quoteAdapter: OPENFOUR_QUOTE_ADAPTER_ADDRESS,
    vaultFactory: "",
  });
  const warning = !errors.walletCap ? walletLimitWarning(form) : null;

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!walletClient || !publicClient || !address) {
      setStatus("Connect your BSC Testnet wallet first.");
      return;
    }
    setSubmitted(true);
    const firstInvalid = FIELDS.find((f) => errors[f.name]);
    if (firstInvalid) {
      if (ADV_FIELDS.some((f) => f.name === firstInvalid.name) && !showAdvanced) {
        setShowAdvanced(true);
      }
      setStatus("Some fields need attention before this can be deployed. They are marked below.");
      requestAnimationFrame(() => document.getElementById(`create-of-${firstInvalid.name}`)?.focus());
      return;
    }
    if (!isAddress(form.auditor.trim() || zeroAddress)) {
      if (!showAdvanced) setShowAdvanced(true);
      setStatus("The auditor must be a valid EVM address, or left empty.");
      requestAnimationFrame(() => document.getElementById("create-of-auditor")?.focus());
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
              <ul className="visual-strip" data-testid="openfour-note">
                <li className="visual-strip__card">
                  <span className="visual-strip__head">
                    <GitBranch size={15} className="visual-strip__icon" aria-hidden="true" />
                    <span>Testnet fork</span>
                  </span>
                  <span className="meta-txt">Runs on our own fork of OpenFour on BSC Testnet, not on OpenFour itself. The deployer signs for Core.</span>
                </li>
                <li className="visual-strip__card">
                  <span className="visual-strip__head">
                    <TrendingUp size={15} className="visual-strip__icon" aria-hidden="true" />
                    <span>Bonding curve</span>
                  </span>
                  <span className="meta-txt">Buys the whole sale amount on the curve so it sells out. No tax vault. Core's ~1% comes back as encrypted quote you claim.</span>
                </li>
                <li className="visual-strip__card">
                  <span className="visual-strip__head">
                    <Lock size={15} className="visual-strip__icon" aria-hidden="true" />
                    <span>Privacy</span>
                  </span>
                  <span className="meta-txt">WBNB amounts stay encrypted (auto-wraps BNB); addresses and total are public.</span>
                </li>
              </ul>
            </div>
          </header>
          <div className="stack-xs">
            <span className="label-txt">Quick raise preset</span>
            <div className="chip-row" role="group" aria-label="OpenFour raise presets">
              {OF_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="quick-chip num"
                  aria-pressed={form.hardCap === preset.hardCap && form.minRaise === preset.minRaise}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      minRaise: preset.minRaise,
                      hardCap: preset.hardCap,
                      walletCap: preset.walletCap,
                    }))
                  }
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="wb-fields">
            {CORE_FIELDS.map((f) => {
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
                  {f.name === "saleDuration" && (
                    <div className="chip-row" role="group" aria-label="Quick duration presets">
                      {OF_DURATIONS.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          className="quick-chip num"
                          aria-pressed={form.saleDuration.trim() === d.value}
                          onClick={() => setForm((p) => ({ ...p, saleDuration: d.value }))}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {(error || hint) && <p className={`meta-txt${error ? " err-txt" : ""}`}>{error ?? hint}</p>}
                </div>
              );
            })}
          </div>

          <div className="stack-sm">
            <button
              type="button"
              className="adv-toggle"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span>Advanced options (Auditor &amp; Creator share)</span>
              <ChevronDown size={16} className="adv-toggle__chev" aria-hidden="true" />
            </button>
            <MotionCollapse open={showAdvanced}>
              <div className="wb-fields">
                {ADV_FIELDS.map((f) => {
                  const error = touched[f.name] || submitted ? errors[f.name] : undefined;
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
                      {error && <p className="meta-txt err-txt">{error}</p>}
                    </div>
                  );
                })}
              </div>
            </MotionCollapse>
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
            <RaiseVisualPreview
              target="fourmeme"
              name={form.name}
              symbol={form.symbol}
              quoteSymbol="WBNB"
              minRaise={form.minRaise}
              hardCap={form.hardCap}
              walletCap={form.walletCap}
            />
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

      <div className="wb-bar" aria-label="Deploy">
        <div className="wb-bar__text">
          <strong className="wb-bar__name">{form.symbol.trim() || "New raise"}</strong>
          <span className="meta-txt num wb-bar__cap">
            {form.minRaise || "?"} to {form.hardCap || "?"} WBNB
          </span>
          {status && (
            <span className="wb-bar__status" role="status">
              {status}
            </span>
          )}
        </div>
        <button type="submit" className="btn btn--primary" disabled={busy || !address}>
          <Rocket size={14} aria-hidden="true" />
          <span>{busy ? "Creating raise" : "Deploy OpenFour"}</span>
        </button>
      </div>
    </form>
  );
}
