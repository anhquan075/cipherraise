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
    <div className="panel stack-sm" data-testid="routing-report">
      <div className="panel__head">
        <h3>
          {mode === "nym" ? <ShieldCheck size={16} style={{ display: "inline", marginRight: 6 }} /> : <Shield size={16} style={{ display: "inline", marginRight: 6 }} />}
          App RPC routing: {mode === "nym" ? "Nym Mixnet (fail-closed)" : "Direct RPC"}
        </h3>
        <div className="btn-row">
          <button type="button" className={`btn btn--sm ${mode === "direct" ? "btn--primary" : "btn--secondary"}`} onClick={() => switchMode("direct")}>
            Direct RPC
          </button>
          <button type="button" className={`btn btn--sm ${mode === "nym" ? "btn--primary" : "btn--secondary"}`} onClick={() => switchMode("nym")}>
            Nym Mixnet
          </button>
        </div>
      </div>
      <p className="meta-txt">
        App-originated RPC reads only. Injected wallet extensions (MetaMask/Rabby) broadcast <code>writeContract()</code>{" "}
        transactions through the wallet&apos;s own RPC unless pointed at a Nym proxy. Switching modes reloads the tab so
        the WASM tunnel initializes cleanly.
      </p>
      {mode === "nym" && !adapterConnected && (
        <p className="meta-txt notice notice--warn">
          Initializing <code>@nymproject/mix-fetch@3.1.2</code> (or setup failed); while disconnected, app RPC reads fail
          closed with <code>MixnetUnavailableError</code> (no clearnet fallback).
        </p>
      )}
      <div className="meta-txt num">
        Routed: {summary.routed} · Clearnet-allowed: {summary.clearnetAllowed} · Blocked: {summary.blocked} · Errors:{" "}
        {summary.errors}
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setSummary(appFlowLog.summary())}>
          Refresh counts
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={downloadJson}>
          <Download size={14} /> Download 4-part JSON
        </button>
      </div>
    </div>
  );
}
