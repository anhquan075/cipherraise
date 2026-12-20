import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronDown, Circle, Cpu, Lock, LockOpen, Rocket } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { decodeEventLog, encodeAbiParameters, isAddress, parseAbiParameters, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  ERC20_ADAPTER_ADDRESS,
  FALLBACK_LAUNCHER_SCHEMA,
  LAUNCHER_FACTORY_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  NATIVE_ADAPTER_ADDRESS,
  PORTAL_ABI,
  PORTAL_ADDRESS,
  TOKEN_IMPL_ADDRESS,
  VAULT_FACTORY_ADDRESS,
  type LauncherFieldSchema,
} from "../lib/contracts";
import { parseUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { formatDuration, validateRaiseForm, walletLimitWarning } from "../lib/raise-form-validation";
import { checkMinimumRaise } from "../lib/creation-floor";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { usePageMeta } from "../lib/use-page-meta";
import { waitForSuccess } from "../lib/wait-for-success";
import { CreateOpenFour } from "../components/CreateOpenFour";
import { MotionCollapse, MotionSwap } from "../components/MotionSwap";
import { RaiseVisualPreview } from "../components/RaiseVisualPreview";
import { FlapMark } from "../components/FlapMark";
import { FourMemeMark } from "../components/FourMemeMark";

/** Quick duration presets in seconds so demo users never have to calculate raw seconds. */
const DURATION_CHIPS = [
  { label: "5m", value: "300" },
  { label: "15m", value: "900" },
  { label: "1h", value: "3600" },
  { label: "24h", value: "86400" },
] as const;

const CREATOR_SHARE_CHIPS = [
  { label: "None", bps: "0", vest: "0" },
  { label: "5%", bps: "500", vest: "2592000" },
  { label: "10%", bps: "1000", vest: "2592000" },
  { label: "20%", bps: "2000", vest: "2592000" },
] as const;

const ADVANCED_FIELDS = new Set(["meta", "quoteAdapter", "vaultFactory", "auditor", "creatorBps", "vestingDuration"]);

const GROUPS = [
  {
    key: "token",
    title: "Token",
    hint: "Name and ticker contributors receive after launch.",
    names: ["name", "symbol"],
  },
  {
    key: "terms",
    title: "Raise terms",
    hint: "Pick a preset or fine-tune caps and sale length.",
    names: ["minRaise", "hardCap", "walletCap", "saleDuration"],
  },
  {
    key: "launch",
    title: "Vanity salt",
    hint: "Mine a 0x7777 token address locally in one click.",
    names: ["salt"],
  },
] as const;

/** Long values that need the whole row. */
const WIDE_FIELDS = new Set(["meta", "salt", "quoteAdapter", "vaultFactory", "auditor"]);

function groupOf(name: string): (typeof GROUPS)[number]["key"] {
  return GROUPS.find((g) => (g.names as readonly string[]).includes(name))?.key ?? "launch";
}

export function Create() {
  usePageMeta(
    "Create a confidential raise",
    "Set the token, the raise terms and the launch salt, then deploy a confidential raise on BSC Testnet. Each wallet's amount stays encrypted; the pool total is revealed once at close.",
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const target = searchParams.get("target") === "fourmeme" ? "fourmeme" : "flap";
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [schemaDesc, setSchemaDesc] = useState(
    "Confidential crowd raise: contribution amounts stay encrypted via Zama FHE; only the total is revealed to launch on Flap."
  );
  const [fields, setFields] = useState<LauncherFieldSchema[]>(FALLBACK_LAUNCHER_SCHEMA);

  const [form, setForm] = useState<Record<string, string>>({
    name: "CipherRaiseToken",
    symbol: "CIPHER",
    meta: "ipfs://cipherraise-raise",
    salt: "",
    minRaise: "2000",
    hardCap: "3000",
    walletCap: "1500",
    saleDuration: "300",
    quoteAdapter: ERC20_ADAPTER_ADDRESS,
    vaultFactory: VAULT_FACTORY_ADDRESS,
    auditor: zeroAddress,
    creatorBps: "0",
    vestingDuration: "0",
  });

  const [mining, setMining] = useState(false);
  const [minedSalt, setMinedSalt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState("");
  // Flap scales its creation floor by this factor for our factory; 10,000 is no discount.
  const [floorMultiplierBps, setFloorMultiplierBps] = useState(10_000);

  useEffect(() => {
    if (!publicClient) return;
    publicClient
      .readContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "launcherFactoryMultiplier",
        args: [LAUNCHER_FACTORY_ADDRESS],
      })
      .then(([enabled, multiplierBps]) => {
        // A factory that is not enabled is treated as 1x by the Portal.
        setFloorMultiplierBps(enabled ? Number(multiplierBps) : 10_000);
      })
      .catch(() => {
        // Keep the full multiplier: the stricter check is the safe default.
      });
  }, [publicClient]);

  useEffect(() => {
    if (!publicClient) return;
    publicClient
      .readContract({
        address: LAUNCHER_FACTORY_ADDRESS,
        abi: LAUNCHER_FACTORY_ABI,
        functionName: "launcherDataSchema",
      })
      .then((res) => {
        if (res.description) setSchemaDesc(res.description);
        if (res.fields.length > 0) {
          setFields(
            res.fields.map((f) => ({
              name: f.name,
              fieldType: f.fieldType,
              description: f.description,
              decimals: Number(f.decimals),
            }))
          );
        }
      })
      .catch(() => {
        // Fallback schema already populated.
      });
  }, [publicClient]);

  const mineSalt = () => {
    setMining(true);
    setStatus("Mining 0x7777 token salt in Web Worker...");
    const worker = new Worker(new URL("../workers/salt.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { type: string; salt?: string; predictedToken?: string; attempts: number; elapsedMs: number };
      if (msg.type === "found" && msg.salt && msg.predictedToken) {
        setForm((prev) => ({ ...prev, salt: msg.salt! }));
        setMinedSalt(msg.predictedToken.toLowerCase().endsWith("7777") ? msg.salt : null);
        setStatus(`Found 0x7777 salt in ${msg.attempts} attempts (${msg.elapsedMs} ms) -> ${msg.predictedToken}`);
        setMining(false);
        worker.terminate();
      }
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  };

  const errors = validateRaiseForm(form);
  // The measured floor is in USD, so the check only applies to the USD quote adapter, whose price is $1.
  if (!errors.minRaise && form.quoteAdapter.trim().toLowerCase() === ERC20_ADAPTER_ADDRESS.toLowerCase()) {
    const floor = checkMinimumRaise(parseUnits6(form.minRaise.trim()), floorMultiplierBps);
    if (!floor.ok) errors.minRaise = floor.message;
  }

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!walletClient || !publicClient || !address) {
      setStatus("Connect your BSC Testnet wallet first.");
      return;
    }
    setSubmitted(true);
    const firstInvalid = fields.find((f) => errors[f.name]);
    if (firstInvalid) {
      if (ADVANCED_FIELDS.has(firstInvalid.name) && !showAdvanced) {
        setShowAdvanced(true);
      }
      setStatus("Some fields need attention before this can be deployed. They are marked below.");
      requestAnimationFrame(() => document.getElementById(`create-${firstInvalid.name}`)?.focus());
      return;
    }
    if (!form.salt.startsWith("0x") || form.salt.length !== 66) {
      setStatus("Mine or provide a 32-byte 0x7777 salt first.");
      return;
    }
    if (!isAddress(form.quoteAdapter) || !isAddress(form.vaultFactory || zeroAddress) || !isAddress(form.auditor || zeroAddress)) {
      if (!showAdvanced) setShowAdvanced(true);
      setStatus("All contract address fields must be valid EVM addresses.");
      const badAddr = !isAddress(form.quoteAdapter) ? "quoteAdapter" : !isAddress(form.vaultFactory || zeroAddress) ? "vaultFactory" : "auditor";
      requestAnimationFrame(() => document.getElementById(`create-${badAddr}`)?.focus());
      return;
    }

    setBusy(true);
    try {
      const saltLockFee = await publicClient.readContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "SALT_LOCK_FEE",
      });
      const encoded = encodeAbiParameters(
        parseAbiParameters(
          "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor, uint16 creatorBps, uint32 vestingDuration)"
        ),
        [
          {
            name: form.name.trim(),
            symbol: form.symbol.trim(),
            meta: form.meta.trim(),
            salt: form.salt as `0x${string}`,
            minRaise: parseUnits6(form.minRaise),
            hardCap: parseUnits6(form.hardCap),
            walletCap: parseUnits6(form.walletCap),
            saleDuration: Number(form.saleDuration),
            quoteAdapter: form.quoteAdapter as `0x${string}`,
            vaultFactory: (form.vaultFactory.trim() || zeroAddress) as `0x${string}`,
            auditor: (form.auditor.trim() || zeroAddress) as `0x${string}`,
            creatorBps: Number(form.creatorBps.trim() || "0"),
            vestingDuration: Number(form.vestingDuration.trim() || "0"),
          },
        ]
      );
      setStatus("Submitting Portal.newLauncher with salt lock fee...");
      const hash = await walletClient.writeContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "newLauncher",
        args: [LAUNCHER_FACTORY_ADDRESS, encoded],
        value: saltLockFee,
        account: address,
        chain: bscTestnet,
        gas: 1_800_000n,
      });
      const receipt = await waitForSuccess(publicClient, hash);
      let created: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() === LAUNCHER_FACTORY_ADDRESS.toLowerCase()) {
          try {
            const decoded = decodeEventLog({
              abi: LAUNCHER_FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === "ConfidentialLauncherCreated") {
              created = decoded.args.launcher;
            }
          } catch {
            // ignore non-factory events
          }
        }
      }
      if (created) {
        navigate(`/raise/${created}`);
      } else {
        setStatus(
          `The launcher was created in transaction ${hash}, but its address could not be read from the receipt. Open the transaction on BscScan, copy the launcher address, and paste it into Find a raise (press /).`
        );
      }
    } catch (err) {
      setStatus(describeError(err, "Failed to create launcher"));
    } finally {
      setBusy(false);
    }
  };

  const isNative = form.quoteAdapter.toLowerCase() === NATIVE_ADAPTER_ADDRESS.toLowerCase();
  const quoteSymbol = isNative ? "cWBNB" : "cUSD";
  const termsOk = !errors.minRaise && !errors.hardCap && !errors.walletCap && !errors.saleDuration;
  const checks = [
    { label: "Token name and symbol", ok: !errors.name && !errors.symbol },
    { label: "Raise terms", ok: termsOk },
    { label: "0x7777 salt mined", ok: !errors.salt },
    { label: "Contract addresses", ok: !errors.quoteAdapter && !errors.vaultFactory && !errors.auditor },
    { label: "Creator share", ok: !errors.creatorBps && !errors.vestingDuration },
  ];
  const readyCount = checks.filter((c) => c.ok).length;
  const duration = Number(form.saleDuration);
  const creatorShareBps = Number(form.creatorBps.trim() || "0");
  const vestingSeconds = Number(form.vestingDuration.trim() || "0");

  const renderField = (field: LauncherFieldSchema) => {
    const error = touched[field.name] || submitted ? errors[field.name] : undefined;
    const hint =
      field.name === "saleDuration" && !errors.saleDuration
        ? `That is ${formatDuration(duration)}.`
        : field.name === "creatorBps" && !errors.creatorBps && creatorShareBps > 0
          ? `That is ${creatorShareBps / 100}% of the tokens distributed at launch.`
          : field.name === "vestingDuration" && !errors.vestingDuration && vestingSeconds > 0
            ? `That is ${formatDuration(vestingSeconds)}, released a little at a time from the launch.`
            : field.name === "salt" && !form.salt
          ? "Required before deploying. Press “Mine 0x7777 salt” to create one."
          : null;
    const warning = field.name === "walletCap" && !error ? walletLimitWarning(form) : null;
    const helpId = `create-${field.name}-help`;
    return (
      <div key={field.name} className={`field-group${WIDE_FIELDS.has(field.name) ? " wb-field--wide" : ""}${field.name === "salt" ? " wb-field--salt" : ""}`}>
        <label htmlFor={`create-${field.name}`} className="label-txt">
          {field.description || field.name}
        </label>
        <div className="row-wrap">
          <input
            id={`create-${field.name}`}
            type="text"
            className="input num"
            value={form[field.name] ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, [field.name]: e.target.value }))}
            onBlur={() => setTouched((t) => ({ ...t, [field.name]: true }))}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint || warning ? helpId : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {field.name === "salt" && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={mineSalt} disabled={mining}>
              <Cpu size={14} aria-hidden="true" />
              <span>{mining ? "Mining" : "Mine 0x7777 salt"}</span>
            </button>
          )}
        </div>
        {field.name === "saleDuration" && (
          <div className="chip-row" role="group" aria-label="Quick duration presets">
            {DURATION_CHIPS.map((c) => (
              <button
                key={c.value}
                type="button"
                className="quick-chip num"
                aria-pressed={form.saleDuration.trim() === c.value}
                onClick={() => setForm((p) => ({ ...p, saleDuration: c.value }))}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        {field.name === "creatorBps" && (
          <div className="chip-row" role="group" aria-label="Quick creator share presets">
            {CREATOR_SHARE_CHIPS.map((c) => (
              <button
                key={c.bps}
                type="button"
                className="quick-chip num"
                aria-pressed={form.creatorBps.trim() === c.bps}
                onClick={() => setForm((p) => ({ ...p, creatorBps: c.bps, vestingDuration: c.vest }))}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        {(error || hint || warning) && (
          <p id={helpId} className={`meta-txt${error ? " err-txt" : ""}`} data-testid={warning && !error ? "wallet-limit-warning" : undefined}>
            {error ?? warning ?? hint}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <div className="stack-xs">
          <h1>Create a confidential raise</h1>
          <p className="lead">
            {target === "flap"
              ? schemaDesc
              : "Confidential raise launching on CipherRaise's BSC Testnet OpenFour (Four.meme) fork."}
          </p>
        </div>

        <div className="row-wrap" data-testid="launch-target-switch">
          <span className="label-txt">Launch on</span>
          <div className="seg-group" role="group" aria-label="Launch target">
            <button type="button" className="seg-btn" aria-pressed={target === "flap"} onClick={() => setSearchParams({})}>
              <FlapMark className="target-pill-mark" />
              <span>Flap Portal</span>
            </button>
            <button type="button" className="seg-btn" aria-pressed={target === "fourmeme"} onClick={() => setSearchParams({ target: "fourmeme" })}>
              <FourMemeMark className="target-pill-mark" />
              <span>Four.meme (OpenFour fork)</span>
            </button>
          </div>
        </div>

        <MotionSwap swapKey={target}>
        {target === "fourmeme" ? (
          <CreateOpenFour />
        ) : (
        <form className="wb-layout" onSubmit={handleSubmit} data-testid="create-raise-form">
          <div className="wb-main">
            {GROUPS.map((group, i) => (
              <section key={group.key} className="wb-section" aria-labelledby={`create-sec-${group.key}`}>
                <header className="wb-section__head">
                  <span className="wb-section__num num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div>
                    <h2 id={`create-sec-${group.key}`} className="wb-section__title">
                      {group.title}
                    </h2>
                    <p className="meta-txt">{group.hint}</p>
                  </div>
                </header>

                {group.key === "terms" && (
                  <div className="stack-xs">
                  <div className="row-wrap">
                    <span className="label-txt">Quote preset</span>
                    <div className="seg-group">
                      <button
                        type="button"
                        className="seg-btn"
                        aria-pressed={!isNative}
                        onClick={() =>
                          setForm((p) => ({ ...p, quoteAdapter: ERC20_ADAPTER_ADDRESS, minRaise: "2000", hardCap: "3000", walletCap: "1500" }))
                        }
                      >
                        cUSD (mintable testnet USD)
                      </button>
                      <button
                        type="button"
                        className="seg-btn"
                        aria-pressed={isNative}
                        onClick={() =>
                          setForm((p) => ({ ...p, quoteAdapter: NATIVE_ADAPTER_ADDRESS, minRaise: "3.5", hardCap: "10", walletCap: "5" }))
                        }
                      >
                        cWBNB (native BNB pool)
                      </button>
                    </div>
                  </div>
                  <p className="meta-txt">Fills defaults below — adjust any field freely.</p>
                  </div>
                )}

                <div className="wb-fields">{fields.filter((f) => !ADVANCED_FIELDS.has(f.name) && groupOf(f.name) === group.key).map(renderField)}</div>
              </section>
            ))}

            <div className="stack-sm">
              <button
                type="button"
                className="adv-toggle"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <span>Advanced options (Metadata, Contracts, Auditor &amp; Creator share)</span>
                <ChevronDown size={16} className="adv-toggle__chev" aria-hidden="true" />
              </button>
              <MotionCollapse open={showAdvanced}>
                <section className="wb-section" aria-label="Advanced launch options">
                  <div className="wb-fields">
                    {fields.filter((f) => ADVANCED_FIELDS.has(f.name)).map(renderField)}
                  </div>
                  <p className="meta-txt" data-testid="creator-share-disclosure">
                    Creator share is public and paid in tokens to the deploying wallet on a fixed vesting schedule (leave both at 0 for none).
                  </p>
                </section>
              </MotionCollapse>
            </div>
          </div>

          {/* Phones: the summary sits below the long form, so the way to deploy stays pinned to the bottom edge. */}
          <div className="wb-bar" data-testid="create-action-bar">
            <p className="wb-bar__text" aria-live="polite">
              <span>
                <span className="num">{readyCount} of {checks.length}</span> ready
              </span>
              {status ? (
                <span className="wb-bar__status" role="status">{status}</span>
              ) : !address ? (
                <span className="wb-bar__status">Connect a wallet to deploy.</span>
              ) : null}
            </p>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !address}>
              <Rocket size={14} aria-hidden="true" />
              <span>{busy ? "Creating launcher" : "Deploy"}</span>
            </button>
          </div>

          <aside className="wb-rail" aria-label="Summary and deploy">
            <section className="raise-card" data-testid="create-summary">
              <h2 className="raise-card__title">Your raise</h2>
              <div className="raise-card__body stack-md">
                <RaiseVisualPreview
                  target="flap"
                  name={form.name}
                  symbol={form.symbol}
                  quoteSymbol={quoteSymbol}
                  minRaise={form.minRaise}
                  hardCap={form.hardCap}
                  walletCap={form.walletCap}
                  hasSalt={!errors.salt && minedSalt !== null && form.salt.trim() === minedSalt}
                />
                <dl className="wb-facts">
                  <div className="wb-facts__row">
                    <dt>Raised in</dt>
                    <dd>{quoteSymbol}</dd>
                  </div>
                  <div className="wb-facts__row">
                    <dt>Minimum to launch</dt>
                    <dd className="num">{errors.minRaise ? "Needs a number" : `${form.minRaise.trim()} ${quoteSymbol}`}</dd>
                  </div>
                  <div className="wb-facts__row">
                    <dt>Maximum raise</dt>
                    <dd className="num">{errors.hardCap ? "Needs a number" : `${form.hardCap.trim()} ${quoteSymbol}`}</dd>
                  </div>
                  <div className="wb-facts__row">
                    <dt>Per wallet, up to</dt>
                    <dd className="num">{errors.walletCap ? "Needs a number" : `${form.walletCap.trim()} ${quoteSymbol}`}</dd>
                  </div>
                  <div className="wb-facts__row">
                    <dt>Open for</dt>
                    <dd>{errors.saleDuration ? "Needs a duration" : formatDuration(duration)}</dd>
                  </div>
                </dl>
                <ul className="wb-checks" aria-label="Before you deploy">
                  {checks.map((c) => (
                    <li key={c.label} data-ok={c.ok}>
                      {c.ok ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
                      <span>
                        {c.label}
                        <span className="visually-hidden">{c.ok ? ", done" : ", still to do"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <ConnectPrompt>Connect a BSC Testnet wallet to deploy. You can fill in the form first.</ConnectPrompt>
                <button type="submit" className="btn btn--primary" disabled={busy || !address}>
                  <Rocket size={14} aria-hidden="true" />
                  <span>{busy ? "Creating launcher" : "Deploy via Flap Portal"}</span>
                </button>
                {status && (
                  <p className="meta-txt" role="status">
                    {status}
                  </p>
                )}
                <p className="meta-txt">Salt mining runs locally in your browser.</p>
              </div>
            </section>

            <section className="raise-card">
              <h2 className="raise-card__title">What this keeps private</h2>
              <ul className="wb-checks raise-card__body">
                <li data-ok="true">
                  <Lock size={14} aria-hidden="true" />
                  <span>Each wallet&apos;s amount stays encrypted</span>
                </li>
                <li data-ok="true">
                  <LockOpen size={14} aria-hidden="true" />
                  <span>Wallet addresses stay public</span>
                </li>
                <li data-ok="true">
                  <LockOpen size={14} aria-hidden="true" />
                  <span>The pool total is revealed once, at close</span>
                </li>
              </ul>
            </section>
          </aside>
        </form>
        )}
        </MotionSwap>
      </div>
    </div>
  );
}
