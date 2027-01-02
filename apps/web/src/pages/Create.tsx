import { Hint, HintButton, walletHint } from "../components/HintButton";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Circle, Coins, Cpu, ExternalLink, Lock, Rocket, Signature, Wallet } from "lucide-react";
import { AssetPath } from "../components/AssetPath";
import { FactStrip } from "../components/FactStrip";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { decodeEventLog, formatEther, zeroAddress, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  DEPLOYMENTS,
  addressUrl,
  shortHex,
  ERC20_ADAPTER_ADDRESS,
  FALLBACK_LAUNCHER_SCHEMA,
  LAUNCHER_FACTORY_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  NATIVE_ADAPTER_ADDRESS,
  PORTAL_ABI,
  PORTAL_ADDRESS,
  TOKEN_IMPL_ADDRESS,
  type LauncherFieldSchema,
} from "../lib/contracts";
import { parseUnits6 } from "../lib/zama";
import { FLAP_DEFAULTS, FLAP_PRESETS, flapRequest } from "../lib/create-request";
import { tokenPredictor } from "../lib/flap-token";
import { describeError } from "../lib/friendly-error";
import { NO_CROWD_NOTE, formatDuration, validateRaiseForm } from "../lib/raise-form-validation";
import { checkMinimumRaise } from "../lib/creation-floor";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { ConnectButton } from "../components/WalletConnection";
import { QuoteMark } from "../components/QuoteMark";
import { usePageMeta } from "../lib/use-page-meta";
import { waitForSuccess } from "../lib/wait-for-success";
import { receiptKey, saveReceipt } from "../lib/raise-receipts";
import { CreateOpenFour } from "../components/CreateOpenFour";
import { launcherLabel } from "../lib/launcher-kind";
import { LIST_FACTORY_ADDRESS, codesProblem, parseCodes, saveCodes } from "../lib/member-list";
import { localStorageOrNothing } from "../components/MemberCode";
import { PRICE_FACTORY_ADDRESS, PRICE_VAULT_FACTORY_ADDRESS, PRICE_VERSION } from "../lib/price-limit";
import { PriceLadder } from "../components/PriceLadder";
import { MotionCollapse, MotionSwap } from "../components/MotionSwap";
import { RaiseVisualPreview } from "../components/RaiseVisualPreview";
import { FlapMark } from "../components/FlapMark";
import { FourMemeMark } from "../components/FourMemeMark";
import { TokenSplit } from "../components/TokenSplit";

const predictToken = tokenPredictor(PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS);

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
    names: ["name", "symbol"],
  },
  {
    key: "terms",
    title: "Raise terms",
    names: ["minRaise", "hardCap", "walletCap", "minContributors", "saleDuration"],
  },
  {
    key: "launch",
    title: "Token address",
    names: ["salt"],
  },
] as const;

/** Long values that need the whole row. */
const WIDE_FIELDS = new Set(["meta", "salt", "quoteAdapter", "vaultFactory", "auditor"]);

function groupOf(name: string): (typeof GROUPS)[number]["key"] {
  return GROUPS.find((g) => (g.names as readonly string[]).includes(name))?.key ?? "launch";
}

const FIELD_HINTS: Record<string, string> = {
  salt: "Flap token addresses end in 7777. Your browser searches for a salt that gives one.",
  minContributors: "Wallets that must each put in a real amount. If the raise misses this or the minimum to launch, its total is never opened and everyone can claim a refund. The contract does not say which one was missed.",
  hardCap: "The most that enters the pool. If more comes in, everyone gets the same part of theirs back, encrypted.",
  auditor: "One address that can decrypt every wallet’s credit and refund, and infer shares and dividends. It cannot be changed later. Use the zero address for none.",
};

/** What changes in a raise where wallets also set a hidden highest price. */
const PRICE_HINTS: Record<string, string> = {
  hardCap: "The highest of the eight prices puts this much in the pool. The minimum to launch gives the lowest.",
  minContributors: "Wallets that must each put in a real amount at the final price. If no price has enough of them, two zeros open and everyone can claim a refund.",
  auditor: "One address that can decrypt every wallet’s amount, never its highest price. It cannot be changed later. Use the zero address for none.",
};

export function Create() {
  usePageMeta(
    "Create a confidential raise",
    "Set the token, the raise terms and the launch salt, then deploy a confidential raise on BSC Testnet. Each wallet's amount stays encrypted; the pool total is revealed only if the raise succeeds.",
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const target = searchParams.get("target") === "fourmeme" ? "fourmeme" : "flap";
  // Hidden price limits and private lists have a factory each, so a raise has one of them at most.
  const priceFactory = target === "flap" && searchParams.get("pricing") === "limits" ? PRICE_FACTORY_ADDRESS : null;
  const listed = target === "flap" && !priceFactory && searchParams.get("access") === "list";
  const flapFactory = priceFactory ?? (listed ? LIST_FACTORY_ADDRESS : LAUNCHER_FACTORY_ADDRESS);
  const deployment = target === "fourmeme" ? DEPLOYMENTS.openfour
    : priceFactory ? { version: PRICE_VERSION, launcherFactory: priceFactory }
    : listed ? { version: DEPLOYMENTS.cipherraise.version, launcherFactory: LIST_FACTORY_ADDRESS } : DEPLOYMENTS.cipherraise;
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [fields, setFields] = useState<LauncherFieldSchema[]>(FALLBACK_LAUNCHER_SCHEMA);

  const { state } = useLocation();
  const [form, setForm] = useState<Record<string, string>>(() => ({
    ...FLAP_DEFAULTS, salt: typeof state?.salt === "string" ? state.salt : "",
    ...(priceFactory && { vaultFactory: PRICE_VAULT_FACTORY_ADDRESS ?? zeroAddress }),
  }));

  const [mining, setMining] = useState(false);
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
        args: [flapFactory],
      })
      .then(([enabled, multiplierBps]) => {
        // A factory that is not enabled is treated as 1x by the Portal.
        setFloorMultiplierBps(enabled ? Number(multiplierBps) : 10_000);
      })
      .catch(() => {
        // Keep the full multiplier: the stricter check is the safe default.
        setFloorMultiplierBps(10_000);
      });
  }, [publicClient, flapFactory]);

  const pickKind = (kind: "plain" | "limits" | "list") => {
    const limits = kind === "limits";
    setSearchParams(limits ? { pricing: "limits" } : kind === "list" ? { access: "list" } : {});
    setForm((p) => ({ ...p, vaultFactory: limits ? PRICE_VAULT_FACTORY_ADDRESS ?? zeroAddress : FLAP_DEFAULTS.vaultFactory,
      // Members still have to open the link and join, so five minutes would be over too soon.
      ...(kind === "list" && p.saleDuration === FLAP_DEFAULTS.saleDuration && { saleDuration: "86400" }) }));
  };

  useEffect(() => {
    if (!publicClient) return;
    publicClient
      .readContract({
        address: LAUNCHER_FACTORY_ADDRESS,
        abi: LAUNCHER_FACTORY_ABI,
        functionName: "launcherDataSchema",
      })
      .then((res) => {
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
        setStatus(`Found 0x7777 salt in ${msg.attempts} attempts (${msg.elapsedMs} ms) -> ${msg.predictedToken}`);
        setMining(false);
        worker.terminate();
      }
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  };

  const codes = listed ? parseCodes(form.codes ?? "") : [];
  const errors = validateRaiseForm(form, !!priceFactory);
  const listProblem = listed && codesProblem(codes);
  if (listProblem) errors.codes = listProblem;
  if (!errors.salt && !predictToken(form.salt.trim() as Hex).endsWith("7777")) {
    errors.salt = "This salt does not produce a Flap address ending in 7777. Mine a new salt.";
  }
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
    const firstInvalid = fields.find((f) => errors[f.name]) ?? (errors.codes ? { name: "codes" } : undefined);
    if (firstInvalid) {
      if (ADVANCED_FIELDS.has(firstInvalid.name) && !showAdvanced) {
        setShowAdvanced(true);
      }
      setStatus("Some fields need attention before this can be deployed. They are marked below.");
      requestAnimationFrame(() => document.getElementById(`create-${firstInvalid.name}`)?.focus());
      return;
    }
    setBusy(true);
    try {
      setStatus("Checking Flap creation on BSC Testnet...");
      const saltLockFee = await publicClient.readContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "SALT_LOCK_FEE",
      });
      const root = listed ? BigInt((await import("../lib/private-whitelist")).listRoot(codes)) : undefined;
      const request = flapRequest(form, address, saltLockFee, flapFactory, root);
      const { result } = await publicClient.simulateContract(request);
      if (result === zeroAddress) throw new Error("Flap returned no launcher address.");
      setStatus(`Review in your wallet. Salt fee: ${formatEther(saltLockFee)} tBNB plus gas.`);
      const hash = await walletClient.writeContract({ ...request, chain: bscTestnet });
      const receipt = await waitForSuccess(publicClient, hash);
      let created: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() === flapFactory.toLowerCase()) {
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
        saveReceipt(receiptKey(created, address), { action: "create", hash: receipt.transactionHash, status: "confirmed" });
        if (listed) saveCodes(localStorageOrNothing(), created, codes);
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

  const isNative = form.quoteAdapter.trim().toLowerCase() === NATIVE_ADAPTER_ADDRESS.toLowerCase();
  const quoteSymbol = isNative ? "cWBNB" : "cUSD";
  const termsOk = !errors.minRaise && !errors.hardCap && !errors.walletCap && !errors.saleDuration;
  const checks = [
    { label: "Token name and symbol", ok: !errors.name && !errors.symbol },
    { label: "Raise terms", ok: termsOk },
    { label: "0x7777 salt", ok: !errors.salt },
    { label: "Contract addresses", ok: !errors.quoteAdapter && !errors.vaultFactory && !errors.auditor },
    { label: "Creator share", ok: !errors.creatorBps && !errors.vestingDuration },
    { label: "Minimum crowd", ok: !errors.minContributors },
    ...(listed ? [{ label: "Member codes", ok: !errors.codes }] : []),
  ];
  const readyCount = checks.filter((c) => c.ok).length;
  const duration = Number(form.saleDuration);
  const creatorShareBps = Number(form.creatorBps.trim() || "0");
  const vestingSeconds = Number(form.vestingDuration.trim() || "0");
  const ladder = priceFactory && !errors.minRaise && !errors.hardCap && !errors.creatorBps
    ? { minRaise: parseUnits6(form.minRaise.trim()), hardCap: parseUnits6(form.hardCap.trim()), creatorBps: creatorShareBps } : null;
  const fieldLabels: Record<string, string> = {
    minRaise: `Minimum to launch (${quoteSymbol})`,
    hardCap: `Maximum raise (${quoteSymbol})`,
    walletCap: `Per-wallet limit (${quoteSymbol})`,
    saleDuration: "Duration (seconds)",
    auditor: "Auditor address (optional)",
    creatorBps: "Creator share (basis points, 0 to 2000)",
    vestingDuration: "Vesting (seconds, 0 for none)",
    minContributors: "Minimum crowd (0 for none, or 2+)",
    salt: "Address salt",
  };

  const renderField = (field: LauncherFieldSchema) => {
    const error = touched[field.name] || submitted ? errors[field.name] : undefined;
    const hint =
      field.name === "saleDuration" && !errors.saleDuration
        ? formatDuration(duration)
        : field.name === "minContributors" && !error && Number(form.minContributors) === 0
            ? NO_CROWD_NOTE
            : null;
    const helpId = `create-${field.name}-help`;
    return (
      <div key={field.name} className={`field-group${WIDE_FIELDS.has(field.name) ? " wb-field--wide" : ""}${field.name === "salt" ? " wb-field--salt" : ""}`}>
        <div className="with-hint">
          <label htmlFor={`create-${field.name}`} className="label-txt">
            {fieldLabels[field.name] ?? (field.description || field.name)}
          </label>
          {FIELD_HINTS[field.name] && <Hint label={`About ${field.name}`}>
            {priceFactory && field.name in PRICE_HINTS ? PRICE_HINTS[field.name] : FIELD_HINTS[field.name]}
          </Hint>}
        </div>
        <div className="row-wrap">
          <input
            id={`create-${field.name}`}
            type="text"
            className="input num"
            value={form[field.name] ?? ""}
            onChange={(e) => setForm((p) => ({ ...p, [field.name]: e.target.value }))}
            onBlur={() => setTouched((t) => ({ ...t, [field.name]: true }))}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? helpId : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {field.name === "salt" && (
            <HintButton type="button" className="btn btn--secondary btn--sm" onClick={mineSalt} reason={mining && "Wait while your browser generates an address salt."}>
              <Cpu size={14} aria-hidden="true" />
              <span>{mining ? "Mining" : "Mine 0x7777 salt"}</span>
            </HintButton>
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
        {(error || hint) && (
          <p id={helpId} className={`meta-txt${error ? " err-txt" : ""}`}>
            {error ?? hint}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg create-page">
        <div className="row-between">
          <div className="stack-xs">
            <h1>Create a raise</h1>
            <FactStrip label="Deployment" items={[[Signature, "Review before signing · BSC Testnet"]]} />
          </div>
          <Link className="btn btn--ghost btn--sm" to="/proof?view=presets" target="_blank" rel="noreferrer">
            Preset checks <ExternalLink size={15} aria-hidden="true" />
          </Link>
        </div>

        <div className="stack-xs launch-target" data-testid="launch-target-switch">
          <div className="stack-xs">
            <div className="choice-grid" role="group" aria-label="Launch target">
              <button type="button" className="quick-chip" aria-pressed={target === "flap"} onClick={() => setSearchParams({})}>
                <FlapMark className="target-pill-mark" />
                <span>Flap Portal</span>
              </button>
              <button type="button" className="quick-chip" aria-pressed={target === "fourmeme"} onClick={() => setSearchParams({ target: "fourmeme" })}>
                <FourMemeMark className="target-pill-mark" />
                <span>Four.meme <small>OpenFour fork</small></span>
              </button>
            </div>
            <div className="row-between meta-txt">
              <span>{launcherLabel(deployment.version)} · Factory{" "}
                <a className="accent-link num" href={addressUrl(deployment.launcherFactory)} target="_blank" rel="noreferrer">
                  {shortHex(deployment.launcherFactory)}
                </a>
              </span>
              <Link className="accent-link" to="/proof?view=contracts" target="_blank" rel="noreferrer">Check contracts</Link>
            </div>
          </div>
          <div aria-live="polite">
            <AssetPath label="Launch and claims" stages={[
              [Lock, "Raise", "Encrypted deposits"],
              [Rocket, "Launch", target === "flap" ? "Trading pool" : "Fork sale"],
              [Coins, "Claim", target === "flap" ? "Tokens + tax dividends" : "Tokens + unused funds"],
            ]} />
          </div>
        </div>

        <MotionSwap swapKey={target}>
        {target === "fourmeme" ? (
          <CreateOpenFour />
        ) : (
        <form className="wb-layout" onSubmit={handleSubmit} data-testid="create-raise-form">
          <div className="wb-main">
            {GROUPS.map((group) => (
              <section key={group.key} className="wb-section" aria-labelledby={`create-sec-${group.key}`}>
                <header className="wb-section__head">
                  <div>
                    <h2 id={`create-sec-${group.key}`} className="wb-section__title">
                      {group.title}
                    </h2>
                  </div>
                </header>

                {group.key === "terms" && (
                  <div className="stack-xs">
                    <span className="label-txt">Contribution token</span>
                    <div className="choice-grid asset-choices" role="group" aria-label="Contribution token">
                      <button
                        type="button"
                        className="quick-chip"
                        aria-pressed={!isNative}
                        onClick={() =>
                          setForm((p) => ({ ...p, ...FLAP_PRESETS.cUSD }))
                        }
                      >
                        <QuoteMark token="cUSD" />
                        <span>cUSD <small>Testnet USD</small></span>
                      </button>
                      <button
                        type="button"
                        className="quick-chip"
                        aria-pressed={isNative}
                        onClick={() =>
                          setForm((p) => ({ ...p, ...FLAP_PRESETS.cWBNB }))
                        }
                      >
                        <QuoteMark token="cWBNB" />
                        <span>cWBNB <small>Native BNB pool</small></span>
                      </button>
                    </div>
                  </div>
                )}

                {group.key === "terms" && (
                  <div className="stack-sm" data-testid="pricing-choice">
                    <div className="choice-grid" role="group" aria-label="Kind of raise">
                      <button type="button" className="quick-chip" aria-pressed={!!priceFactory} onClick={() => pickKind(priceFactory ? "plain" : "limits")}>Hidden limits</button>
                      <Hint label="About hidden limits">
                        Each wallet also sets a hidden highest price. Everyone who buys pays one price, and a wallet below it gets all its money back.
                      </Hint>
                      <button type="button" className="quick-chip" aria-pressed={listed} onClick={() => pickKind(listed ? "plain" : "list")}>Private list</button>
                      <Hint label="About the private list">
                        Only people on your list can contribute. They prove it without saying who they are. The chain stores one number made from the
                        list, and you cannot change the list later. Collect the codes first. Each member makes their own.
                      </Hint>
                    </div>
                    {listed && (
                      <div className="field-group">
                        <div className="row-between">
                          <label htmlFor="create-codes" className="label-txt">Member codes</label>
                          <Link className="accent-link meta-txt" to="/member" target="_blank">Get a code</Link>
                        </div>
                        <textarea
                          id="create-codes"
                          className="input num"
                          rows={4}
                          placeholder="One code per line"
                          value={form.codes ?? ""}
                          onChange={(e) => setForm((p) => ({ ...p, codes: e.target.value }))}
                          onBlur={() => setTouched((t) => ({ ...t, codes: true }))}
                          aria-invalid={errors.codes && (touched.codes || submitted) ? true : undefined}
                          aria-describedby="create-codes-help"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <p id="create-codes-help" className={`meta-txt${errors.codes && (touched.codes || submitted) ? " err-txt" : ""}`}>
                          {!errors.codes ? `${codes.length} members` : (touched.codes || submitted) && errors.codes}
                        </p>
                      </div>
                    )}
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
                <span>Advanced options</span>
                <ChevronDown size={16} className="adv-toggle__chev" aria-hidden="true" />
              </button>
              <MotionCollapse open={showAdvanced}>
                <section className="wb-section" aria-label="Advanced launch options">
                  <div className="wb-fields">
                    {fields.filter((f) => ADVANCED_FIELDS.has(f.name)).map(renderField)}
                  </div>
                  <FactStrip label="Auditor rights" items={[
                    [Wallet, "An auditor reads every wallet’s amounts"],
                  ]} />
                  {!errors.creatorBps && !errors.vestingDuration && <TokenSplit bps={creatorShareBps} seconds={vestingSeconds} />}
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
              ) : !form.salt ? (
                <span className="wb-bar__status">Generate an address salt</span>
              ) : null}
            </p>
            {address ? (
              <HintButton type="submit" className="btn btn--primary btn--sm" reason={busy && "Wait for this raise to finish deploying."}>
                <Rocket size={14} aria-hidden="true" />
                <span>{busy ? "Creating launcher" : "Deploy"}</span>
              </HintButton>
            ) : <ConnectButton compact primary />}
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
                  hasSalt={!errors.salt}
                />
                {ladder && (
                  <div className="stack-xs">
                    <span className="label-txt">Price per million</span>
                    <PriceLadder terms={ladder} symbol={quoteSymbol} />
                  </div>
                )}
                <dl className="wb-facts">
                  {/* The eight prices already say where the raise starts and stops. */}
                  {!ladder && <>
                    <div className="wb-facts__row">
                      <dt>Minimum to launch</dt>
                      <dd className="num">{errors.minRaise ? "Needs a number" : `${form.minRaise.trim()} ${quoteSymbol}`}</dd>
                    </div>
                    <div className="wb-facts__row">
                      <dt>Maximum raise</dt>
                      <dd className="num">{errors.hardCap ? "Needs a number" : `${form.hardCap.trim()} ${quoteSymbol}`}</dd>
                    </div>
                  </>}
                  <div className="wb-facts__row">
                    <dt>Per wallet</dt>
                    <dd className="num">{errors.walletCap ? "Needs a number" : `${form.walletCap.trim()} ${quoteSymbol}`}</dd>
                  </div>
                  <div className="wb-facts__row">
                    <dt>Open for</dt>
                    <dd>{errors.saleDuration ? "Needs a duration" : formatDuration(duration)}</dd>
                  </div>
                </dl>
                <div className="readiness stack-xs">
                  <div aria-hidden="true">
                    {checks.map(c => <span key={c.label} data-ok={c.ok} />)}
                  </div>
                  <span className="meta-txt" aria-live="polite">{readyCount} of {checks.length} checks passed</span>
                  {checks.filter(c => !c.ok).map(c => (
                    <span key={c.label} className="row-wrap meta-txt">
                      <Circle size={14} aria-hidden="true" />{c.label}
                    </span>
                  ))}
                </div>
                <FactStrip label="Public information" items={[[Wallet, priceFactory ? "Public: addresses and final price" : "Public: addresses and final total"]]} />
                <ConnectPrompt primary>Deploy with a testnet wallet.</ConnectPrompt>
                <HintButton type="submit" className="btn btn--primary" reason={busy ? "Wait for this raise to finish deploying." : walletHint(false, address)}>
                  <Rocket size={14} aria-hidden="true" />
                  <span>{busy ? "Creating launcher" : "Deploy via Flap Portal"}</span>
                </HintButton>
                {status && (
                  <p className="meta-txt create-status" role="status">
                    {status}
                  </p>
                )}
              </div>
            </section>

          </aside>
        </form>
        )}
        </MotionSwap>
      </div>
    </div>
  );
}
