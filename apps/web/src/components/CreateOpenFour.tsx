import { Hint, HintButton, walletHint } from "./HintButton";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Eye, Rocket } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { TokenSplit } from "./TokenSplit";
import { DetailRows } from "./DetailRows";
import { MotionCollapse } from "./MotionSwap";
import { RaiseVisualPreview } from "./RaiseVisualPreview";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bytesToHex, decodeEventLog, formatEther, isAddress, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  OPENFOUR_CORE_ADDRESS,
  OPENFOUR_FACTORY_ABI,
  OPENFOUR_FACTORY_ADDRESS,
  OPENFOUR_QUOTE_ADAPTER_ADDRESS,
  OPENFOUR_MODULES,
  OPENFOUR_TEMPLATE,
  SEALED_PRESET_ID,
} from "../lib/openfour";
import { addressUrl, shortHex } from "../lib/contracts";
import { OF_DEFAULTS, OF_PRESETS, openFourRequest, sealedOpenFourRequest } from "../lib/create-request";
import { describeError } from "../lib/friendly-error";
import { NO_CROWD_NOTE, formatDuration, validateRaiseForm } from "../lib/raise-form-validation";
import { ConnectPrompt } from "./ConnectPrompt";
import { ConnectButton } from "./WalletConnection";
import { waitForSuccess } from "../lib/wait-for-success";
import { receiptKey, saveReceipt } from "../lib/raise-receipts";

const CORE_FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: "name", label: "Token name" },
  { name: "symbol", label: "Token symbol" },
  { name: "minRaise", label: "Minimum to launch (WBNB)" },
  { name: "hardCap", label: "Maximum raise (WBNB)" },
  { name: "walletCap", label: "Per-wallet limit (WBNB)" },
  { name: "minContributors", label: "Minimum crowd (0 for none, or 2+)" },
  { name: "saleDuration", label: "Open for (seconds)" },
];

const FIELD_HINTS: Record<string, string> = {
  hardCap: "The most that enters the pool. If more comes in, everyone gets the same part of theirs back, encrypted.",
  minContributors: "Wallets that must each put in a real amount. If the raise misses this or the minimum to launch, its total is never opened and everyone can claim a refund.",
};

const ADV_FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: "auditor", label: "Auditor address (optional)", wide: true },
  { name: "creatorBps", label: "Creator share (basis points, 0 for none)" },
  { name: "vestingDuration", label: "Creator share vesting (seconds, 0 for none)" },
];

const FIELDS = [...CORE_FIELDS, ...ADV_FIELDS];

const OF_DURATIONS = [
  { label: "5m", value: "300" },
  { label: "15m", value: "900" },
  { label: "1h", value: "3600" },
] as const;

/** 800000000 tokens as "800M". */
const tokenCount = (wei: bigint) =>
  new Intl.NumberFormat("en", { notation: "compact" }).format(Number(formatEther(wei)));

/**
 * The create form for the Four.meme target. It builds an OpenFour raise through our own factory on the OpenFour fork:
 * the token preset, supply and sale amount are fixed (the supply is one Four.meme's mainnet preset accepts too), and the
 * token itself is created later, by `launch`, with a signature from the fork's Core signer.
 */
export function CreateOpenFour() {
  const navigate = useNavigate();
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [form, setForm] = useState<Record<string, string>>(OF_DEFAULTS);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [ownModules, setOwnModules] = useState(false);

  // The shared validator also checks fields this form does not have; give those a valid stand-in.
  const errors = validateRaiseForm({
    ...form,
    salt: `0x${"1".repeat(64)}`,
    quoteAdapter: OPENFOUR_QUOTE_ADAPTER_ADDRESS,
    vaultFactory: "",
  });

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
      setStatus("Checking OpenFour fork creation on BSC Testnet...");
      let hash: `0x${string}`;
      if (ownModules) {
        const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
        const launcher = await publicClient.readContract({
          address: OPENFOUR_FACTORY_ADDRESS, abi: OPENFOUR_FACTORY_ABI, functionName: "predictLauncher", args: [address, salt],
        });
        const request = sealedOpenFourRequest(form, address, salt, launcher);
        const { result } = await publicClient.simulateContract(request);
        // The modules answer only to the address in their settings. Anywhere else this raise could never launch.
        if (result !== launcher) throw new Error("The fork would create the raise at another address.");
        setStatus("Review the OpenFour raise in your wallet.");
        hash = await walletClient.writeContract({ ...request, chain: bscTestnet });
      } else {
        const request = openFourRequest(form, address);
        const { result } = await publicClient.simulateContract(request);
        if (result === zeroAddress) throw new Error("The fork returned no launcher address.");
        setStatus("Review the OpenFour raise in your wallet.");
        hash = await walletClient.writeContract({ ...request, chain: bscTestnet });
      }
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
      if (created) {
        saveReceipt(receiptKey(created, address), { action: "create", hash: receipt.transactionHash, status: "confirmed" });
        navigate(`/raise/${created}`);
      } else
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
          <header className="stack-xs" data-testid="openfour-note">
            <h2 id="create-of-note" className="wb-section__title">OpenFour on BSC Testnet</h2>
            <p className="meta-txt with-hint">Our own fork of OpenFour, not production
              <Hint label="About the fork">
                A launch needs the fork’s Core signer and a full sell-out. Unused cWBNB is returned. There is no tax vault. Wraps, addresses and
                the final total are public.
              </Hint>
            </p>
          </header>
          <div className="stack-xs">
            <span className="label-txt with-hint">Token settings
              <Hint label="About token settings">
                Our two modules add a rule and a record. While the token is on its curve, only this raise can buy it. The token also
                stores which raise and factory made it. Before a token is created, our validator checks that both modules name the
                same raise. A launch here buys the whole sale at once, so the buy rule matters only when a curve stays open. Four.meme
                has not reviewed them.
              </Hint>
            </span>
            <div className="choice-grid" role="group" aria-label="Token settings">
              <button type="button" className="quick-chip" aria-pressed={!ownModules} onClick={() => setOwnModules(false)}>
                <span>Bonding V1</span>
              </button>
              <button type="button" className="quick-chip" aria-pressed={ownModules} onClick={() => setOwnModules(true)}>
                <span>Our modules <small>Buy rule</small></span>
              </button>
            </div>
          </div>
          <div className="stack-xs">
            <span className="label-txt">Raise size</span>
            <div className="chip-row" role="group" aria-label="OpenFour raise presets">
              {OF_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="quick-chip num"
                  aria-pressed={form.hardCap === preset.hardCap && form.minRaise === preset.minRaise && form.walletCap === preset.walletCap}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      minRaise: preset.minRaise,
                      hardCap: preset.hardCap,
                      walletCap: preset.walletCap,
                    }))
                  }
                >
                  {preset.label} <small>{preset.hardCap} BNB</small>
                </button>
              ))}
            </div>
          </div>

          <div className="wb-fields">
            {CORE_FIELDS.map((f) => {
              const error = touched[f.name] || submitted ? errors[f.name] : undefined;
              const hint =
                f.name === "saleDuration" && !errors.saleDuration
                  ? formatDuration(duration)
                  : f.name === "minContributors" && !error && Number(form.minContributors) === 0
                    ? NO_CROWD_NOTE
                    : null;
              return (
                <div key={f.name} className={`field-group${f.wide ? " wb-field--wide" : ""}`}>
                  <div className="with-hint">
                    <label htmlFor={`create-of-${f.name}`} className="label-txt">
                      {f.label}
                    </label>
                    {FIELD_HINTS[f.name] && <Hint label={`About ${f.name}`}>{FIELD_HINTS[f.name]}</Hint>}
                  </div>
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
              <span>Advanced options</span>
              <ChevronDown size={16} className="adv-toggle__chev" aria-hidden="true" />
            </button>
            <MotionCollapse open={showAdvanced}>
              <div className="wb-fields">
                {ADV_FIELDS.map((f) => {
                  const error = touched[f.name] || submitted ? errors[f.name] : undefined;
                  return (
                    <div key={f.name} className={`field-group${f.wide ? " wb-field--wide" : ""}`}>
                      <div className="with-hint">
                        <label htmlFor={`create-of-${f.name}`} className="label-txt">
                          {f.label}
                        </label>
                      </div>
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
                      {error ? <p className="meta-txt err-txt">{error}</p>
                        : null}
                    </div>
                  );
                })}
              </div>
              <FactStrip label="Auditor rights" items={[
                [Eye, <span className="with-hint">An auditor reads every wallet’s amounts<Hint label="About the auditor">
                  It can also infer shares and returns. It is fixed at creation. Use the zero address for none.
                </Hint></span>],
              ]} />
              {!errors.creatorBps && !errors.vestingDuration &&
                <TokenSplit bps={Number(form.creatorBps)} seconds={Number(form.vestingDuration)} />}
            </MotionCollapse>
          </div>
          <DetailRows rows={[
            [`Preset ${ownModules ? SEALED_PRESET_ID : OPENFOUR_TEMPLATE.presetId}`, `${tokenCount(OPENFOUR_TEMPLATE.saleAmount)} of ${tokenCount(OPENFOUR_TEMPLATE.maxSupply)} tokens`],
            ["Required hash", ownModules
              ? "Set from the raise’s own address · Rechecked at launch"
              : <span title={OPENFOUR_TEMPLATE.paramsHash}>{shortHex(OPENFOUR_TEMPLATE.paramsHash)} · Rechecked at launch</span>],
            ...(ownModules ? OPENFOUR_MODULES.map(([name, module]) => [name, <a key={module} className="accent-link num"
              href={addressUrl(module)} target="_blank" rel="noreferrer">{shortHex(module)}</a>] as const) : []),
            ["Fork Core", <a className="accent-link num" href={addressUrl(OPENFOUR_CORE_ADDRESS)} target="_blank" rel="noreferrer">
              {shortHex(OPENFOUR_CORE_ADDRESS)}
            </a>],
          ]} />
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
            <ConnectPrompt primary>Deploy with a BSC Testnet wallet.</ConnectPrompt>
            <HintButton type="submit" className="btn btn--primary" reason={busy ? "Wait for this raise to finish deploying." : walletHint(false, address)}>
              <Rocket size={14} aria-hidden="true" />
              <span>{busy ? "Creating raise" : "Deploy on OpenFour fork"}</span>
            </HintButton>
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
        {address ? (
          <HintButton type="submit" className="btn btn--primary" reason={busy && "Wait for this raise to finish deploying."}>
            <Rocket size={14} aria-hidden="true" />
            <span>{busy ? "Creating raise" : "Deploy OpenFour"}</span>
          </HintButton>
        ) : <ConnectButton compact primary />}
      </div>
    </form>
  );
}
