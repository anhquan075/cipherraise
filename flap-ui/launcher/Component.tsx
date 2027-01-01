import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

type Messages = Record<string, string>;
type AbiParameter = { name: string; type: string; components?: readonly AbiParameter[] };
type Receipt = { status: "success" | "pending" | "reverted" | "unverified"; hash: string; launcherAddress?: string };
type Action = (typeof ACTIONS)[number];
type Identity = Readonly<{ chainId: number; factoryAddress: string }>;

/** What Flap's page lends us. Every part is optional: a read-only preview has none of it. */
type Host = Readonly<{
  wallet?: Readonly<{
    account: string | null;
    chainId: number | null;
    pendingHash?: string | null;
    connect(): void;
    switchChain(): Promise<void>;
  }>;
  quote?(): Promise<string | null>;
  encode?(parameters: readonly AbiParameter[], values: readonly unknown[]): string;
  findSalt?(): Promise<string>;
  submit?(input: { kind: "create"; configuration: string; valueWei: string } | { kind: "action"; action: Action }): Promise<Receipt>;
  checkReceipt?(hash: string): Promise<Receipt>;
  refresh?(): void;
  redirect?(path: string): boolean;
  openLauncher?(address: string): void;
}>;

/** Flap hands over whole numbers as decimal strings, and null for anything it could not read. */
type Snapshot = Readonly<{
  state?: string | null;
  deadline?: string | null;
  closedAt?: string | null;
  finalizedAt?: string | null;
  minRaise?: string | null;
  hardCap?: string | null;
  walletCap?: string | null;
  minWallets?: string | null;
  total?: string | null;
  quote?: string | null;
  token?: string | null;
  joined?: boolean | null;
  claimed?: boolean | null;
  refunded?: boolean | null;
}>;

type ConfigProps = {
  context: Readonly<{ identity: Identity; locale: string }>;
  messages: Messages;
  host?: Host;
};
type LauncherProps = {
  context: Readonly<{ identity: Identity; locale: string; launcherAddress: string | null; snapshot: Snapshot | null }>;
  messages: Messages;
  host?: Host;
};

const ACTIONS = ["claim", "refund", "close", "launch", "abortStalledClose", "abortLaunch"] as const;

// Limits and waiting times in ConfidentialCrowdLauncher.sol. scripts/flap-ui.test.ts compares them.
const MIN_SALE_DURATION = 60;
const MAX_SALE_DURATION = 30 * 86_400;
const MAX_NAME_LENGTH = 64;
const MAX_SYMBOL_LENGTH = 32;
const CLOSE_TIMEOUT = 7 * 86_400;
const ABORT_LAUNCH_DELAY = 86_400;
const MAX_CREATOR_BPS = 2_000;
const MIN_VESTING_DURATION = 30 * 86_400;
const MAX_VESTING_DURATION = 4 * 365 * 86_400;
const MAX_UINT64 = 18_446_744_073_709_551_615n;
/** Flap refuses a pool that is too small. Our own Create page asks for the same amount. */
const SMALLEST_USD_RAISE = 1_950_000_000n;
/** What Flap's Portal charges on BSC Testnet to reserve a token address. The contract turns down any other amount. */
const RESERVATION_FEE = "5000000000000000";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const VAULT_FACTORY = "0x6f60a8E869e278210B93fA43623DAa1F3a599936";
/** The two currencies our testnet factory accepts, with amounts to start from. */
const CURRENCIES = {
  USD: { adapter: "0xd653343c8F3D4e4D8cC23efD0A2Da0bf8135c0f4", minRaise: "2000", hardCap: "3000", walletCap: "1500" },
  tBNB: { adapter: "0xd83F5A50904c2C1B216dff55725c5E17109b2815", minRaise: "3.5", hardCap: "10", walletCap: "5" },
};
const QUOTE_NAMES: Record<string, string> = {
  "0xf68a432d75ac4e7c457d3e502aec6f288843f2cf": "USD",
  "0xfc337ebff8bd53377bc2237aebadb2589f47fdd5": "tBNB",
};
/** `RaiseConfig` in ConfidentialCrowdLauncher.sol. */
const RAISE_CONFIG: readonly AbiParameter[] = [
  { name: "config", type: "tuple", components: [
    { name: "name", type: "string" },
    { name: "symbol", type: "string" },
    { name: "meta", type: "string" },
    { name: "salt", type: "bytes32" },
    { name: "minRaise", type: "uint64" },
    { name: "hardCap", type: "uint64" },
    { name: "walletCap", type: "uint64" },
    { name: "saleDuration", type: "uint32" },
    { name: "quoteAdapter", type: "address" },
    { name: "vaultFactory", type: "address" },
    { name: "auditor", type: "address" },
    { name: "creatorBps", type: "uint16" },
    { name: "vestingDuration", type: "uint32" },
    { name: "minContributors", type: "uint16" },
  ] },
];

const gold = "#F5BD48";
const line = "1px solid #484B51";
const shell: CSSProperties = {
  boxSizing: "border-box", display: "grid", gap: 20, padding: "clamp(16px, 4vw, 24px)", border: line, borderRadius: 8,
  background: "#131210", color: "#F4F1EA", colorScheme: "dark", accentColor: gold, lineHeight: 1.5,
};
const text: CSSProperties = { margin: 0, maxWidth: "60ch" };
const quiet: CSSProperties = { ...text, color: "#B9B4A9", fontSize: 14 };
const wrong: CSSProperties = { ...text, color: "#FF9C8F", fontSize: 14 };
const columns: CSSProperties = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))" };
/** Room for a label, and for a header that stays on screen, when the page moves to a field or a title. */
const landing: CSSProperties = { scrollMarginTop: 96 };
const heading: CSSProperties = { ...landing, margin: 0, outline: "none" };
const control: CSSProperties = {
  ...landing, boxSizing: "border-box", width: "100%", minWidth: 0, minHeight: 44, padding: "8px 12px", border: "1px solid #7C786F",
  borderRadius: 6, background: "#1C1A17", color: "inherit", font: "inherit", fontSize: 16,
};

const isHash = (value: unknown): value is string => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
const isAddress = (value: unknown): value is string => typeof value === "string" && /^0x(?!0{40}$)[0-9a-f]{40}$/i.test(value);

/** Launcher amounts have six decimals. They arrive as strings, so this never rounds. */
function amount(units: string, unit: string) {
  const digits = units.padStart(7, "0");
  const whole = digits.slice(0, -6).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = digits.slice(-6).replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""}${unit ? ` ${unit}` : ""}`;
}

/** A total for reading. It is cut, never rounded up, so it cannot say more than was raised. */
function shortAmount(units: string, unit: string) {
  const dropped = unit === "tBNB" ? 2 : 4;
  return amount(units.length > dropped ? units.slice(0, -dropped) + "0".repeat(dropped) : units, unit);
}

/** "3 days", in the reader's language. */
function duration(count: number, unit: "minute" | "hour" | "day", locale: string) {
  return Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(count);
}
function timeLeft(seconds: number, locale: string) {
  if (seconds >= 2 * 86_400) return duration(Math.floor(seconds / 86_400), "day", locale);
  if (seconds >= 2 * 3_600) return duration(Math.floor(seconds / 3_600), "hour", locale);
  return duration(Math.max(1, Math.floor(seconds / 60)), "minute", locale);
}

/** "3.5" becomes 3500000n. Null when it is not an amount above zero that the contract can hold. */
function units(value: string) {
  const match = /^(\d{1,14})(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!match) return null;
  const total = BigInt(match[1] + (match[2] ?? "").padEnd(6, "0"));
  return total > 0n && total <= MAX_UINT64 ? total : null;
}

/** The contract counts a name in UTF-8 bytes. Infinity for text that has no such form. */
function byteLength(value: string) {
  try {
    return encodeURIComponent(value).replace(/%../g, "x").length;
  } catch {
    return Infinity;
  }
}

/** Flap's page throws these names. Anything else gets the caller's own sentence. */
function explain(cause: unknown, messages: Messages, fallback: string) {
  const known: Record<string, string> = {
    walletUnavailable: messages.walletUnavailable, connectWallet: messages.connectFirst, wrongChain: messages.wrongNetwork,
    walletRejected: messages.cancelled, walletBusy: messages.walletBusy, simulationFailed: messages.refused,
    creationFeeChanged: messages.feeChanged, factoryUnavailable: messages.factoryUnavailable,
    invalidTransaction: messages.refused, saltUnavailable: messages.noAddress, receiptUnavailable: messages.noReceipt,
  };
  return cause instanceof Error && Object.hasOwn(known, cause.message) ? known[cause.message] : fallback;
}

/** One thing at a time, however often a button is pressed. */
function useTask(messages: Messages) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  async function run(task: () => Promise<void>, fallback: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(explain(cause, messages, fallback));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

/** The last transaction of this wallet. Flap also remembers one that was still waiting when the page closed. */
function lastReceipt(sent: { account: string; receipt: Receipt } | null, account: string | undefined, pendingHash: string | null | undefined): Receipt | null {
  const own = sent && sent.account === account ? sent.receipt : null;
  return isHash(pendingHash) && own?.hash !== pendingHash ? { status: "pending", hash: pendingHash } : own;
}
const unsettled = (receipt: Receipt | null) => receipt?.status === "pending" || receipt?.status === "unverified";

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 16px", padding: "12px 0", borderTop: line }}>
      <dt style={{ color: "#B9B4A9" }}>{name}</dt>
      <dd style={{ margin: 0, overflowWrap: "anywhere" }}>{children}</dd>
    </div>
  );
}

function Button({ children, onClick, disabled = false, main = false }: { children: ReactNode; onClick: () => void; disabled?: boolean; main?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} style={{
      minHeight: 44, padding: "8px 18px", borderRadius: 6, border: main ? `1px solid ${gold}` : "1px solid #7C786F",
      background: main ? gold : "transparent", color: main ? "#1B1508" : "#F4F1EA", font: "inherit", fontWeight: 600,
      opacity: disabled ? 0.55 : 1, cursor: disabled ? "default" : "pointer",
    }}>{children}</button>
  );
}

function Field({ label, hint, problem, children }: {
  label: string; hint?: string; problem?: string; children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const note = problem ?? hint;
  return (
    <div style={{ display: "grid", gap: 6, alignContent: "start", minWidth: 0 }}>
      <label htmlFor={id} style={{ fontWeight: 600 }}>{label}</label>
      {children({ id, describedBy: note ? `${id}-note` : undefined, invalid: !!problem })}
      {note && <p id={`${id}-note`} style={problem ? wrong : quiet}>{note}</p>}
    </div>
  );
}

function Outcome({ receipt, messages, busy, onCheck }: { receipt: Receipt | null; messages: Messages; busy: boolean; onCheck?: () => void }) {
  if (!receipt) return null;
  const said = { success: messages.success, pending: messages.pending, reverted: messages.reverted, unverified: messages.unverified };
  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
      <p role="status" style={text}>{said[receipt.status]}</p>
      {isHash(receipt.hash) && <code style={{ overflowWrap: "anywhere", fontSize: 13 }}>{receipt.hash}</code>}
      {unsettled(receipt) && onCheck && <Button onClick={onCheck} disabled={busy}>{messages.checkAgain}</Button>}
    </div>
  );
}

/** Flap allows no outside links in a package, so the address is there to copy: one click selects all of it. */
function SiteAddress({ label, hint, launcher }: { label: string; hint?: string; launcher: string }) {
  return (
    <Field label={label} hint={hint}>
      {({ id, describedBy }) => (
        <input id={id} readOnly value={`cipherraise.vercel.app/raise/${launcher}`} aria-describedby={describedBy} style={{ ...control, maxWidth: 580 }}
          onFocus={event => event.currentTarget.select()} onClick={event => event.currentTarget.select()} />
      )}
    </Field>
  );
}

type Unit = "minutes" | "hours" | "days";
const SECONDS: Record<Unit, number> = { minutes: 60, hours: 3_600, days: 86_400 };
const UNITS = { minutes: "minute", hours: "hour", days: "day" } as const;
const blank = {
  name: "", symbol: "", currency: "USD" as keyof typeof CURRENCIES, length: "24", unit: "hours" as Unit,
  minRaise: CURRENCIES.USD.minRaise, hardCap: CURRENCIES.USD.hardCap, walletCap: CURRENCIES.USD.walletCap,
  minWallets: "3", auditor: "", share: "0", vestingDays: "365",
};
type Form = typeof blank;

/** Checks every rule the contract has, and says in words which fields break one. */
function readForm(form: Form, messages: Messages) {
  const problems: Partial<Record<keyof Form, string>> = {};
  const name = form.name.trim();
  const symbol = form.symbol.trim();
  if (!name) problems.name = messages.nameMissing;
  else if (byteLength(name) > MAX_NAME_LENGTH) problems.name = messages.nameRule;
  if (!symbol) problems.symbol = messages.symbolMissing;
  else if (byteLength(symbol) > MAX_SYMBOL_LENGTH) problems.symbol = messages.symbolRule;

  const minRaise = units(form.minRaise);
  const hardCap = units(form.hardCap);
  const walletCap = units(form.walletCap);
  if (minRaise === null) problems.minRaise = messages.amountRule;
  else if (form.currency === "USD" && minRaise < SMALLEST_USD_RAISE) problems.minRaise = messages.smallRaise;
  if (hardCap === null) problems.hardCap = messages.amountRule;
  else if (minRaise !== null && hardCap < minRaise) problems.hardCap = messages.maximumRule;
  if (walletCap === null) problems.walletCap = messages.amountRule;
  else if (hardCap !== null && walletCap > hardCap) problems.walletCap = messages.walletRule;

  const saleDuration = /^\d{1,6}$/.test(form.length.trim()) ? Number(form.length) * SECONDS[form.unit] : 0;
  if (saleDuration < MIN_SALE_DURATION || saleDuration > MAX_SALE_DURATION) problems.length = messages.lengthRule;
  const minContributors = /^\d{1,5}$/.test(form.minWallets.trim()) ? Number(form.minWallets) : -1;
  if (minContributors < 0 || minContributors === 1 || minContributors > 65_535) problems.minWallets = messages.crowdRule;

  const auditor = form.auditor.trim().toLowerCase();
  if (auditor && !isAddress(auditor)) problems.auditor = messages.auditorRule;
  const creatorBps = /^\d{1,2}(\.\d{1,2})?$/.test(form.share.trim()) ? Math.round(Number(form.share) * 100) : -1;
  if (creatorBps < 0 || creatorBps > MAX_CREATOR_BPS) problems.share = messages.shareRule;
  const vesting = /^\d{1,4}$/.test(form.vestingDays.trim()) ? Number(form.vestingDays) * 86_400 : 0;
  if (creatorBps > 0 && (vesting < MIN_VESTING_DURATION || vesting > MAX_VESTING_DURATION)) problems.vestingDays = messages.vestingRule;

  if (Object.keys(problems).length || minRaise === null || hardCap === null || walletCap === null) return { problems, values: null };
  return {
    problems,
    values: {
      name, symbol, meta: "ipfs://cipherraise-raise", minRaise, hardCap, walletCap, saleDuration,
      quoteAdapter: CURRENCIES[form.currency].adapter, vaultFactory: VAULT_FACTORY, auditor: auditor || ZERO_ADDRESS,
      creatorBps, vestingDuration: creatorBps ? vesting : 0, minContributors,
    },
  };
}

export function LauncherConfig({ context, messages, host }: ConfigProps) {
  const [form, setForm] = useState<Form>(blank);
  const [tried, setTried] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [prepared, setPrepared] = useState<{ configuration: string; valueWei: string } | null>(null);
  const [sent, setSent] = useState<{ account: string; receipt: Receipt } | null>(null);
  const { busy, error, setError, run } = useTask(messages);
  const box = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** Goes up by one at each press of Review or Edit, so the page moves to what changed even if the same thing is wrong again. */
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!step) return;
    const fields = Array.from(box.current?.querySelectorAll<HTMLElement>('[aria-invalid="true"]') ?? []);
    for (const field of fields) field.closest("details")?.setAttribute("open", "");
    (fields[0] ?? title.current)?.focus();
  }, [step]);

  const { problems, values } = readForm(form, messages);
  const shown = tried ? problems : {};
  const account = host?.wallet?.account?.toLowerCase();
  const wrongChain = host?.wallet?.chainId !== context.identity.chainId;
  const canSend = !!host?.wallet && !!host?.findSalt && !!host?.encode && !!host?.submit;
  const receipt = lastReceipt(sent, account, host?.wallet?.pendingHash);
  const waiting = unsettled(receipt);
  const created = receipt?.status === "success";
  const raise = created && isAddress(receipt.launcherAddress) ? receipt.launcherAddress : null;
  const unitNames: Record<Unit, string> = { minutes: messages.minutes, hours: messages.hours, days: messages.days };

  function edit(change: Partial<Form>) {
    setForm(current => ({ ...current, ...change }));
    setPrepared(null);
    setError(null);
  }

  /** Reads the fee and looks for a token address, so that the next press goes straight to the wallet. */
  function prepare() {
    if (!canSend || !values) return;
    void run(async () => {
      let fee: string | null | undefined = null;
      try { fee = await host?.quote?.(); } catch { /* Our factory leaves the fee to Flap's Portal, where it is fixed. */ }
      const salt = await host?.findSalt?.();
      if (!isHash(salt)) throw Error("saltUnavailable");
      const configuration = host?.encode?.(RAISE_CONFIG, [{ ...values, salt }]);
      if (!configuration) throw Error("invalidTransaction");
      setPrepared({ configuration, valueWei: typeof fee === "string" && /^[1-9]\d*$/.test(fee) ? fee : RESERVATION_FEE });
    }, messages.noAddress);
  }

  function review() {
    setTried(true);
    setStep(current => current + 1);
    if (!values) { setError(messages.fixFields); return; }
    setError(null);
    setReviewing(true);
    if (account && !wrongChain) prepare();
  }

  function create() {
    if (!prepared || !account || wrongChain || waiting || created) return;
    void run(async () => {
      try {
        const answer = await host?.submit?.({ kind: "create", ...prepared });
        if (answer) setSent({ account, receipt: answer });
      } finally {
        // A reserved address works once, so another attempt starts with a new one.
        setPrepared(null);
      }
    }, messages.notSent);
  }

  function check() {
    if (!receipt || !account) return;
    void run(async () => {
      const answer = await host?.checkReceipt?.(receipt.hash);
      if (answer) setSent({ account, receipt: answer });
    }, messages.noReceipt);
  }

  const field = (key: "name" | "symbol" | "minRaise" | "hardCap" | "walletCap" | "minWallets" | "auditor" | "share" | "vestingDays",
    label: string, hint?: string, numeric = true) => (
    <Field label={label} hint={hint} problem={shown[key]}>
      {({ id, describedBy, invalid }) => (
        <input id={id} value={form[key]} autoComplete="off" inputMode={numeric ? "decimal" : "text"} aria-describedby={describedBy}
          aria-invalid={invalid} style={control} onChange={event => edit({ [key]: event.target.value })} />
      )}
    </Field>
  );

  return (
    <section ref={box} style={shell} aria-label={messages.createTitle}>
      <div style={{ display: "grid", gap: 8 }}>
        <h2 ref={title} tabIndex={-1} style={heading}>{created ? messages.createdTitle : reviewing ? messages.reviewTitle : messages.createTitle}</h2>
        <p style={text}>{created ? messages.createdNote : reviewing ? messages.reviewNote : messages.summary}</p>
      </div>

      {!reviewing && (
        <>
          <div style={columns}>
            {field("name", messages.name, undefined, false)}
            {field("symbol", messages.symbol, undefined, false)}
          </div>
          <div style={columns}>
            <Field label={messages.currency}>
              {({ id }) => (
                <select id={id} value={form.currency} style={control} onChange={event => {
                  const currency = event.target.value === "tBNB" ? "tBNB" : "USD";
                  const { minRaise, hardCap, walletCap } = CURRENCIES[currency];
                  edit({ currency, minRaise, hardCap, walletCap });
                }}>
                  <option value="USD">USD</option>
                  <option value="tBNB">tBNB</option>
                </select>
              )}
            </Field>
            {field("minRaise", messages.minimum, form.currency === "tBNB" ? messages.smallPool : undefined)}
            {field("hardCap", messages.maximum, messages.maximumHint)}
            {field("walletCap", messages.perWallet)}
          </div>
          <div style={columns}>
            {field("minWallets", messages.wallets, form.minWallets.trim() === "0" ? messages.noCrowd : messages.crowdHint)}
            <Field label={messages.length} problem={shown.length}>
              {({ id, describedBy, invalid }) => (
                <div style={{ display: "grid", gap: 8, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)" }}>
                  <input id={id} value={form.length} autoComplete="off" inputMode="numeric" aria-describedby={describedBy} aria-invalid={invalid}
                    style={control} onChange={event => edit({ length: event.target.value })} />
                  <select aria-label={messages.unit} value={form.unit} style={control} onChange={event => edit({ unit: event.target.value as Unit })}>
                    {(["minutes", "hours", "days"] as const).map(unit => <option key={unit} value={unit}>{unitNames[unit]}</option>)}
                  </select>
                </div>
              )}
            </Field>
          </div>
          <details style={{ borderTop: line, paddingTop: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 32 }}>{messages.optional}</summary>
            <div style={{ ...columns, marginTop: 12 }}>
              {field("auditor", messages.auditor, messages.auditorHint, false)}
              {field("share", messages.share, messages.shareHint)}
              {field("vestingDays", messages.vesting)}
            </div>
          </details>
        </>
      )}

      {reviewing && values && (
        <dl style={{ margin: 0 }}>
          <Row name={messages.token}>{values.name} ({values.symbol})</Row>
          <Row name={messages.minimum}>{amount(values.minRaise.toString(), form.currency)}</Row>
          <Row name={messages.maximum}>{amount(values.hardCap.toString(), form.currency)}</Row>
          <Row name={messages.perWallet}>{amount(values.walletCap.toString(), form.currency)}</Row>
          <Row name={messages.wallets}>{values.minContributors || messages.none}</Row>
          <Row name={messages.length}>{duration(Number(form.length), UNITS[form.unit], context.locale)}</Row>
          <Row name={messages.auditor}>{values.auditor === ZERO_ADDRESS ? messages.none : <code>{values.auditor}</code>}</Row>
          <Row name={messages.creatorShare}>{!values.creatorBps ? messages.none : messages.shareOver
            .replace("{share}", `${values.creatorBps / 100}%`).replace("{time}", duration(values.vestingDuration / 86_400, "day", context.locale))}</Row>
          {prepared && <Row name={messages.fee}>{amount((BigInt(prepared.valueWei) / 1_000_000_000_000n).toString(), "tBNB")}</Row>}
        </dl>
      )}

      {error && <p role="alert" style={wrong}>{error}</p>}
      <Outcome receipt={receipt} messages={messages} busy={busy} onCheck={host?.checkReceipt ? check : undefined} />
      {reviewing && !canSend && <p role="status" style={text}>{messages.previewOnly}</p>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {raise && host?.openLauncher && <Button main onClick={() => host?.openLauncher?.(raise)}>{messages.openRaise}</Button>}
        {!waiting && !created && !reviewing && <Button main onClick={review}>{messages.review}</Button>}
        {!waiting && !created && reviewing && canSend && (
          !account ? <Button main onClick={() => host?.wallet?.connect()}>{messages.connect}</Button>
            : wrongChain ? <Button main disabled={busy} onClick={() => void run(async () => { await host?.wallet?.switchChain(); }, messages.walletUnavailable)}>{messages.switchNetwork}</Button>
              : prepared ? <Button main disabled={busy} onClick={create}>{busy ? messages.confirmInWallet : messages.create}</Button>
                : <Button main disabled={busy} onClick={prepare}>{busy ? messages.preparing : messages.prepare}</Button>
        )}
        {!waiting && !created && reviewing && <Button disabled={busy} onClick={() => { setReviewing(false); setPrepared(null); setError(null); setStep(current => current + 1); }}>{messages.edit}</Button>}
      </div>
      <p style={quiet}>{messages.publicNote}</p>
    </section>
  );
}

export function Launcher({ context, messages, host }: LauncherProps) {
  const { launcherAddress, snapshot, identity, locale } = context;
  const [asked, setAsked] = useState<Action | null>(null);
  const [sent, setSent] = useState<{ account: string; action?: Action; receipt: Receipt } | null>(null);
  const { busy, error, setError, run } = useTask(messages);

  const state = snapshot?.state;
  const total = snapshot?.total;
  const unit = QUOTE_NAMES[(snapshot?.quote ?? "").toLowerCase()] ?? "";
  const show = (value: string | null | undefined) => (typeof value === "string" ? amount(value, unit) : messages.unknown);
  const now = Date.now() / 1000;
  const passed = (start: string | null | undefined, wait: number) => typeof start === "string" && Number(start) > 0 && now >= Number(start) + wait;
  const ended = passed(snapshot?.deadline, 0);

  const stage = state === "0" ? (ended ? messages.ended : messages.open)
    : state === "1" || state === "5" ? messages.closing
    : state === "3" ? messages.launching
    : state === "4" ? messages.launched
    : state === "2" ? messages.refunding
    : messages.unknown;
  const next = state === "0" ? (ended ? messages.nextEnded : messages.nextOpen)
    : state === "1" || state === "5" ? messages.nextClosing
    : state === "3" ? messages.nextLaunching
    : state === "4" ? messages.nextLaunched
    : state === "2" ? messages.nextRefunding
    : null;
  // The launcher writes the total only after both minimums are met. A failed raise leaves zero here.
  const opened = (state === "3" || state === "4" || state === "2") && typeof total === "string" && total !== "0";
  const totalText = opened ? shortAmount(total, unit)
    : state === "2" ? messages.neverOpened
    : typeof state === "string" ? messages.encrypted
    : messages.unknown;
  const deadline = typeof snapshot?.deadline === "string"
    ? Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(Number(snapshot.deadline) * 1000)
    : null;
  const left = state === "0" && !ended && deadline ? timeLeft(Number(snapshot?.deadline) - now, locale) : null;
  const token = isAddress(snapshot?.token) ? snapshot.token : null;

  const wallet = host?.wallet;
  const account = wallet?.account?.toLowerCase();
  const wrongChain = wallet?.chainId !== identity.chainId;
  const canSend = !!wallet && !!host?.submit;
  const receipt = lastReceipt(sent, account, wallet?.pendingHash);
  const waiting = unsettled(receipt);

  const joined = snapshot?.joined === true;
  const possible: Record<Action, boolean> = {
    claim: state === "4" && joined && snapshot?.claimed === false,
    refund: state === "2" && joined && snapshot?.refunded === false,
    close: (state === "0" || state === "5") && ended,
    launch: state === "3",
    abortStalledClose: (state === "1" || state === "5") && passed(snapshot?.closedAt, CLOSE_TIMEOUT),
    abortLaunch: state === "3" && passed(snapshot?.finalizedAt, ABORT_LAUNCH_DELAY),
  };
  const labels: Record<Action, string> = {
    claim: messages.claim, refund: messages.refund, close: messages.close, launch: messages.launch,
    abortStalledClose: messages.openRefunds, abortLaunch: messages.openRefunds,
  };
  const effects: Record<Action, string> = {
    claim: messages.claimEffect, refund: messages.refundEffect, close: messages.closeEffect, launch: messages.launchEffect,
    abortStalledClose: messages.stalledEffect, abortLaunch: messages.abortEffect,
  };
  // The page reads the chain again after a success. Until the answer is in, the same button must not come back.
  const justDone = sent?.account === account && sent?.receipt.status === "success" ? sent.action : undefined;
  const offered = ACTIONS.filter(action => possible[action] && action !== justDone);
  const chosen = asked && offered.includes(asked) ? asked : null;
  const settled = state === "2" || state === "4";
  const own = !snapshot ? null
    : !account ? (settled && canSend ? messages.connectJoined : null)
    : !settled ? (joined ? messages.hasJoined : null)
    : snapshot.joined === false ? messages.notJoined
    : state === "4" && snapshot.claimed ? messages.hasClaimed
    : state === "2" && snapshot.refunded ? messages.hasRefund
    : null;

  function keep(answer: Receipt, action?: Action) {
    if (!account) return;
    setSent({ account, action, receipt: answer });
    if (answer.status === "success") host?.refresh?.();
  }

  function confirm() {
    if (!chosen || !account || wrongChain || waiting) return;
    void run(async () => {
      try {
        const answer = await host?.submit?.({ kind: "action", action: chosen });
        if (answer) keep(answer, chosen);
      } finally {
        setAsked(null);
      }
    }, messages.notSent);
  }

  function check() {
    if (!receipt) return;
    void run(async () => {
      const answer = await host?.checkReceipt?.(receipt.hash);
      if (answer) keep(answer, sent?.action);
    }, messages.noReceipt);
  }

  if (!launcherAddress) {
    return (
      <section style={shell}>
        <h2 style={{ margin: 0 }}>{messages.title}</h2>
        <p role="status" style={text}>{messages.noRaise}</p>
      </section>
    );
  }

  const mayConnect = canSend && (settled || offered.length > 0);
  const contributing = state === "0" && !ended;
  const actionNeeded = mayConnect && (!account || wrongChain || (!waiting && offered.length > 0));

  return (
    <section style={shell} aria-label={messages.title}>
      <div style={{ display: "grid", gap: 8 }}>
        <p style={quiet}>{messages.title} <span title={launcherAddress}>{launcherAddress.slice(0, 6)}…{launcherAddress.slice(-4)}</span></p>
        <h2 style={{ ...heading, color: gold }}>{stage}</h2>
        {next && <p style={text}>{next}</p>}
      </div>
      {!snapshot && <p role="status" style={text}>{messages.readFailed}</p>}

      {own && <p role="status" style={text}>{own}</p>}
      {chosen && <p style={text}>{effects[chosen]}</p>}
      {error && <p role="alert" style={wrong}>{error}</p>}
      <Outcome receipt={receipt} messages={messages} busy={busy} onCheck={host?.checkReceipt ? check : undefined} />

      {(actionNeeded || (token && host?.redirect)) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {mayConnect && !account && <Button main onClick={() => wallet.connect()}>{messages.connect}</Button>}
          {mayConnect && account && wrongChain && (
            <Button main disabled={busy} onClick={() => void run(() => wallet.switchChain(), messages.walletUnavailable)}>{messages.switchNetwork}</Button>
          )}
          {canSend && account && !wrongChain && !waiting && (chosen ? (
            <>
              <Button main disabled={busy} onClick={confirm}>{busy ? messages.confirmInWallet : messages.confirm}</Button>
              <Button disabled={busy} onClick={() => setAsked(null)}>{messages.back}</Button>
            </>
          ) : offered.map((action, index) => (
            <Button key={action} main={index === 0} onClick={() => { setError(null); setAsked(action); }}>{labels[action]}</Button>
          )))}
          {token && host?.redirect && (
            <Button main={!actionNeeded && !waiting} onClick={() => { if (!host?.redirect?.(`/bnb-testnet/${token.toLowerCase()}`)) setError(messages.noTokenPage); }}>{messages.openToken}</Button>
          )}
        </div>
      )}

      {contributing && <SiteAddress label={messages.contribute} hint={messages.join} launcher={launcherAddress} />}

      <dl style={{ margin: 0 }}>
        <Row name={messages.total}>{totalText}</Row>
        <Row name={messages.minimum}>{show(snapshot?.minRaise)}</Row>
        <Row name={messages.maximum}>{show(snapshot?.hardCap)}</Row>
        <Row name={messages.perWallet}>{show(snapshot?.walletCap)}</Row>
        <Row name={messages.wallets}>{snapshot?.minWallets === "0" ? messages.none : snapshot?.minWallets ?? messages.unknown}</Row>
        <Row name={messages.deadline}>{deadline ? `${deadline} UTC${left ? ` (${messages.left.replace("{time}", left)})` : ""}` : messages.unknown}</Row>
        {token && <Row name={messages.token}><code>{token}</code></Row>}
      </dl>

      {!contributing && <SiteAddress label={settled ? messages.manage : messages.follow} hint={messages.copyHint} launcher={launcherAddress} />}
      {host?.refresh && <div><Button onClick={() => host?.refresh?.()}>{messages.refresh}</Button></div>}
      <p style={quiet}>{messages.publicNote}</p>
    </section>
  );
}
