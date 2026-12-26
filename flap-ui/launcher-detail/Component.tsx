import type { ReactNode } from "react";

type Snapshot = Readonly<{
  state?: string | null;
  deadline?: string | null;
  minRaise?: string | null;
  hardCap?: string | null;
  minWallets?: string | null;
  total?: string | null;
  quote?: string | null;
  token?: string | null;
}>;

type LauncherProps = {
  context: Readonly<{
    identity: { chainId: number };
    launcherAddress: string | null;
    snapshot: Snapshot | null;
  }>;
  messages: Record<string, string>;
};

const EMPTY_ADDRESS = "0x0000000000000000000000000000000000000000";
/** The two encrypted quote tokens our testnet factory accepts. */
const QUOTE_NAMES: Record<string, string> = {
  "0xf68a432d75ac4e7c457d3e502aec6f288843f2cf": "USD",
  "0xfc337ebff8bd53377bc2237aebadb2589f47fdd5": "tBNB",
};
const gold = "#F5BD48";
const line = "1px solid #484B51";

/** Launcher amounts have six decimals. They arrive as strings, so this never rounds. */
function amount(units: string, unit: string) {
  const digits = units.padStart(7, "0");
  const whole = digits.slice(0, -6).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = digits.slice(-6).replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""}${unit ? ` ${unit}` : ""}`;
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 16px", padding: "12px 0", borderTop: line }}>
      <dt style={{ opacity: 0.72 }}>{name}</dt>
      <dd style={{ margin: 0, overflowWrap: "anywhere" }}>{children}</dd>
    </div>
  );
}

export function Launcher({ context, messages }: LauncherProps) {
  const { launcherAddress, snapshot } = context;
  const state = snapshot?.state;
  const total = snapshot?.total;
  const unit = QUOTE_NAMES[(snapshot?.quote ?? "").toLowerCase()] ?? "";
  const show = (units: string | null | undefined) => (typeof units === "string" ? amount(units, unit) : messages.unknown);

  const stage = state === "0" ? messages.open
    : state === "1" || state === "5" ? messages.closing
    : state === "3" ? messages.launching
    : state === "4" ? messages.launched
    : state === "2" ? messages.refunding
    : messages.unknown;
  // The launcher writes the total only after both minimums are met. A failed raise leaves zero here.
  const opened = (state === "3" || state === "4" || state === "2") && typeof total === "string" && total !== "0";
  const totalText = opened ? show(total)
    : state === "2" ? messages.neverOpened
    : typeof state === "string" ? messages.encrypted
    : messages.unknown;
  const deadline = typeof snapshot?.deadline === "string"
    ? Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(Number(snapshot.deadline) * 1000)
    : null;
  const token = snapshot?.token && snapshot.token !== EMPTY_ADDRESS ? snapshot.token : null;

  if (!launcherAddress) {
    return (
      <section style={{ padding: 20, border: line, borderRadius: 8 }}>
        <h2 style={{ margin: 0 }}>{messages.title}</h2>
        <p role="status" style={{ margin: "12px 0 0" }}>{messages.noRaise}</p>
      </section>
    );
  }

  return (
    <section style={{ padding: 20, border: line, borderRadius: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "4px 16px" }}>
        <h2 style={{ margin: 0 }}>{messages.title}</h2>
        <strong style={{ color: gold }}>{stage}</strong>
      </div>
      <p style={{ margin: "8px 0 16px", maxWidth: "60ch", lineHeight: 1.5 }}>{messages.summary}</p>
      {!snapshot && <p role="status" style={{ margin: "0 0 16px" }}>{messages.readFailed}</p>}
      <dl style={{ margin: 0 }}>
        <Row name={messages.total}>{totalText}</Row>
        <Row name={messages.minimum}>{show(snapshot?.minRaise)}</Row>
        <Row name={messages.maximum}>{show(snapshot?.hardCap)}</Row>
        <Row name={messages.wallets}>{snapshot?.minWallets ?? messages.unknown}</Row>
        <Row name={messages.deadline}>{deadline ? `${deadline} UTC` : messages.unknown}</Row>
        {token && <Row name={messages.token}><code>{token}</code></Row>}
      </dl>
      <p style={{ margin: "16px 0 0", maxWidth: "60ch", lineHeight: 1.5 }}>
        {state === "0" ? messages.join : state === "2" || state === "4" ? messages.manage : messages.follow}{" "}
        <code style={{ overflowWrap: "anywhere" }}>cipherraise.vercel.app/raise/{launcherAddress}</code>
      </p>
      <p style={{ margin: "8px 0 0", maxWidth: "60ch", lineHeight: 1.5, opacity: 0.72 }}>{messages.publicNote}</p>
    </section>
  );
}
