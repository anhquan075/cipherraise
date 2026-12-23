import { useState } from "react";
import { Download, Shield, ShieldCheck } from "lucide-react";
import {
  appFlowLog,
  buildRoutingReport,
  getMixFetchAdapter,
  getRpcMode,
  setRpcModeWithReload,
  type RpcMode,
} from "../lib/nym-transport";
import { Hint } from "./HintButton";

/**
 * Opt-in Nym Mixnet toggle + 4-part Routing Report for app-originated RPC reads.
 * Explicitly discloses that browser wallet-extension broadcasts use the wallet's own RPC.
 */
export function RoutingReport() {
  const mode = getRpcMode();
  const [summary, setSummary] = useState(() => appFlowLog.summary());
  const adapterConnected = getMixFetchAdapter() !== null;

  const switchMode = (next: RpcMode) => {
    if (next === mode) return;
    setRpcModeWithReload(next);
  };

  const downloadJson = () => {
    const report = buildRoutingReport({});
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nym-routing-report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="wb-section stack-md" aria-labelledby="routing-report-title" data-testid="routing-report">
      <div className="row-between">
        <h2 id="routing-report-title" className="wb-section__title row-wrap">
          {mode === "nym" ? <ShieldCheck size={18} aria-hidden="true" /> : <Shield size={18} aria-hidden="true" />}
          <span>App RPC routing: {mode === "nym" ? "Nym Mixnet (fail-closed)" : "Direct RPC"}</span>
          <Hint label="About app RPC routing">
            This covers the reads this app makes. MetaMask and Rabby send transactions through their own RPC unless you point them at a
            Nym proxy. Switching reloads the tab so the tunnel starts cleanly.
          </Hint>
        </h2>
        <div className="seg-group" role="group" aria-label="App RPC routing mode">
          <button
            type="button"
            className="seg-btn"
            aria-pressed={mode === "direct"}
            onClick={() => switchMode("direct")}
          >
            Direct RPC
          </button>
          <button
            type="button"
            className="seg-btn"
            aria-pressed={mode === "nym"}
            onClick={() => switchMode("nym")}
          >
            Nym Mixnet
          </button>
        </div>
      </div>
      {mode === "nym" && !adapterConnected && (
        <div className="notice-band notice-band--warn" role="status">
          <p className="meta-txt">
            Initializing <code>@nymproject/mix-fetch@3.1.2</code> (or setup failed); while disconnected, app RPC reads fail
            closed with <code>MixnetUnavailableError</code> (no clearnet fallback).
          </p>
        </div>
      )}
      <div className="row-between">
        <p className="meta-txt num">
          Routed: {summary.routed} · Clearnet-allowed: {summary.clearnetAllowed} · Blocked: {summary.blocked} · Cancelled: {summary.cancelled} ·
          Errors: {summary.errors}
        </p>
        <div className="row-wrap">
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setSummary(appFlowLog.summary())}>
            Refresh counts
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={downloadJson}>
            <Download size={14} aria-hidden="true" />
            <span>Download 4-part JSON</span>
          </button>
        </div>
      </div>
    </section>
  );
}
