import { useState } from "react";
import { usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { ScanLine } from "lucide-react";
import { checkPermissions, checkRecordedRun, type RecordedRun } from "../lib/recorded-check";
import { MotionCollapse, MotionSwap } from "./MotionSwap";

const outcomes = {
  2: "Three refund events matched encrypted transfers to the original wallets.",
  4: "8 receipts matched: contributions, launch, shares, vault sync and dividends.",
  7: "10 receipts matched: contributions, sell-out, shares and returned quote.",
};

export function RecordedCheck({ run, primary = false }: { run: RecordedRun; primary?: boolean }) {
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [state, setState] = useState<"idle" | "pending" | "matched" | "mismatch" | "network" | "unavailable">("idle");
  const messages = {
    idle: "Check public events without a wallet. Private amounts stay encrypted.",
    pending: "Reading BSC Testnet…",
    matched: `${outcomes[run]} Private amounts not verified.`,
    mismatch: "The chain data did not match the recording. Inspect the receipts.",
    network: "Wrong network. This check requires BSC Testnet.",
    unavailable: "Could not read all records. Retry or open the receipts in BscScan.",
  };
  async function check() {
    if (!client || state === "pending") return;
    setState("pending");
    try {
      setState(await checkRecordedRun(client, run));
    } catch {
      setState("unavailable");
    }
  }
  return (
    <div className="stack-sm">
      <div className="row-wrap recorded-check">
        <button type="button" className={`btn btn--sm ${primary && state !== "matched" ? "btn--primary" : "btn--secondary"}`}
          onClick={check} disabled={!client || state === "pending"}>
          <ScanLine size={16} aria-hidden="true" /> Check Run {run} on chain
        </button>
        <div role="status" className={state === "matched" ? "ok-txt" : "meta-txt"}>
          <MotionSwap swapKey={state}>{messages[state]}</MotionSwap>
        </div>
      </div>
      {run !== 2 && <MotionCollapse open={state === "matched"}><PermissionSample run={run} /></MotionCollapse>}
    </div>
  );
}

function PermissionSample({ run }: { run: 4 | 7 }) {
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkPermissions>> | "loading" | "error" | null>(null);
  const labels = run === 4 ? ["Relayer A", "Holder B", "Wallet C"] : ["Holder 1", "Wallet 2", "Wallet 3"];
  async function read() {
    if (!client) return;
    setResult("loading");
    try {
      setResult(await checkPermissions(client, run));
    } catch {
      setResult("error");
    }
  }
  return (
    <div className="stack-xs">
      <div className="row-wrap">
        <button className="btn btn--primary btn--sm" type="button" disabled={!client || result === "loading"} onClick={read}>
          Check decryption permissions
        </button>
        <span className="meta-txt">{run === 4 ? "B’s cumulative dividend" : "Wallet 1’s share balance"}</span>
      </div>
      <div role="status">
        {result === "loading" ? "Reading permissions…" : result === "error" ? "Permissions unavailable. Try again." : result && (
          <MotionSwap swapKey={result.blockNumber.toString()} className="stack-xs">
            <div className="access-sample">
              {[...labels, "Public"].map((label, i) => (
                <div key={label}><span>{label}</span><strong>{result.flags[i] ? "Allowed" : "Off"}</strong></div>
              ))}
            </div>
            <p className="meta-txt">
              {!result.expected && <strong>Unexpected permissions. </strong>}
              <a className="accent-link" href={`https://testnet.bscscan.com/block/${result.blockNumber}`} target="_blank" rel="noreferrer">
                Block {result.blockNumber.toString()}
              </a> · Three wallet permissions and the public flag only. No decryption requested.
            </p>
          </MotionSwap>
        )}
      </div>
    </div>
  );
}
