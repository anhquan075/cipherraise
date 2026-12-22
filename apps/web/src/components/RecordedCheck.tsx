import { Hint, HintButton } from "./HintButton";
import { useState } from "react";
import { Check, ExternalLink, ScanLine } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { addressUrl, shortHex } from "../lib/contracts";
import { checkPermissions, checkRecordedRun, quoteRate, runFourPool, budgets, isFlapRun, isForkRun, type ForkRun, type RecordedRun } from "../lib/recorded-check";
import { MotionCollapse, MotionSwap } from "./MotionSwap";
import { flapRuns } from "../lib/flap-demo";

const outcomes = {
  4: "10 receipts matched",
  7: "10 receipts matched",
  8: "11 receipts matched · v1.3 settings confirmed",
  10: "23 receipts matched",
  13: "12 receipts matched · v1.4 settings confirmed",
  17: "Zero published in place of the total · 3 refunds matched the original wallets",
  22: "11 receipts matched · v1.5 settings confirmed",
  23: "23 receipts matched",
};

export function RecordedCheck({ run, primary = false }: { run: RecordedRun; primary?: boolean }) {
  const [state, setState] = useState<"idle" | "pending" | "matched" | "mismatch" | "network" | "unavailable">("idle");
  const [progress, setProgress] = useState({ count: 0, backup: false });
  const total = { 4: 10, 7: 10, 8: 11, 10: 23, 13: 12, 17: 4, 22: 11, 23: 23 }[run];
  const pool = isFlapRun(run) ? flapRuns[run].pool : runFourPool;
  const messages = {
    idle: `Check ${total} public receipts. No wallet needed.`,
    pending: progress.backup ? "Retrying on a second BSC Testnet node..." : "Reading BSC Testnet receipts...",
    matched: outcomes[run],
    mismatch: "The chain data did not match the recording. Inspect the receipts.",
    network: "Wrong network. This check requires BSC Testnet.",
    unavailable: "Could not read all records. Retry or open the receipts in BscScan.",
  };
  async function check() {
    if (state === "pending") return;
    setProgress({ count: 0, backup: false });
    setState("pending");
    try {
      const { readRecording } = await import("../lib/public-reads");
      setState(await readRecording((client, backup) => {
        setProgress({ count: 0, backup });
        return checkRecordedRun(client, run, count => setProgress({ count, backup }));
      }));
    } catch {
      setState("unavailable");
    }
  }
  return (
    <div className="stack-sm recorded-results">
      <div className="row-wrap recorded-check">
        <HintButton type="button" className={`btn btn--sm ${primary && state !== "matched" ? "btn--primary" : "btn--secondary"}`}
          onClick={check} reason={state === "pending" && messages.pending} aria-busy={state === "pending"}>
          {state === "matched" ? <Check size={16} aria-hidden="true" /> : <ScanLine size={16} aria-hidden="true" />}
          {state === "pending" ? `Checking ${progress.count} of ${total}` :
            state === "matched" ? `Run ${run} matched · Recheck` :
            state === "idle" ? `Check Run ${run} on chain` : `Retry Run ${run}`}
        </HintButton>
        <div role="status" className="check-status" aria-atomic="true">
          <MotionSwap swapKey={state}>
            {state === "matched" ? <>
              <strong className="ok-txt">{messages[state]}</strong>
              <span>Private amounts not verified on chain</span>
            </> : messages[state]}
          </MotionSwap>
        </div>
      </div>
      {run !== 17 && <MotionCollapse open={state === "matched"} className="stack-md">
        {!isForkRun(run) ? (
          <div className="market-result">
            <FactStrip label="Matched events in order" items={[
              [Check, "Portal launch"],
              [Check, `Wallet ${isFlapRun(run) ? "D" : "C"} buy and sell`],
              [Check, "Vault revenue sync"],
              [Check, isFlapRun(run) ? "5 dividend claims" : "2 dividend claims"],
            ]} />
            <a className="accent-link row-wrap" href={addressUrl(pool)} target="_blank" rel="noreferrer">
              pool {shortHex(pool)} <ExternalLink size={14} aria-hidden="true" />
            </a>
            <span>Receipts show event order, not the source of every tax payment.</span>
          </div>
        ) : <BudgetBreakdown run={run} />}
        <PermissionSample run={run} />
      </MotionCollapse>}
    </div>
  );
}

function BudgetBreakdown({ run }: { run: ForkRun }) {
  const { total, leftoverWei } = budgets[run];
  const budget = total * quoteRate;
  return (
    <div className="stack-xs">
      <div className="with-hint">
        <h3>Where the WBNB went</h3>
        <Hint label="About rounding">
          The launcher rewrapped {String(leftoverWei / quoteRate)} whole cWBNB base units. Each claim rounds down separately.
          For example, a fictional 25% stake in a 19-unit return gets 4 units, not 4.75. The remainder stays in the contract.
        </Hint>
      </div>
      <dl className="access-sample">
        {([
          ["Budget (wei)", budget],
          ["Spent (wei)", budget - leftoverWei],
          ["Rewrapped (wei)", leftoverWei / quoteRate * quoteRate],
          ["Below one unit (wei)", leftoverWei % quoteRate],
        ] as const).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd className="num">{value.toLocaleString("en-US")}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function PermissionSample({ run }: { run: Exclude<RecordedRun, 17> }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkPermissions>> | "loading" | "error" | null>(null);
  const flap = run === 4 || isFlapRun(run);
  const labels = flap ? ["Relayer A", "Holder B", "Wallet C"] : ["Holder 1", "Wallet 2", "Wallet 3"];
  if (isFlapRun(run)) labels.push("Wallet D", "Wallet E");
  async function read() {
    if (result === "loading") return;
    setResult("loading");
    try {
      const { readRecording } = await import("../lib/public-reads");
      setResult(await readRecording(client => checkPermissions(client, run)));
    } catch {
      setResult("error");
    }
  }
  return (
    <div className="stack-xs permission-sample">
      <div className="row-between">
        <strong>{flap ? "Wallet B’s cumulative dividend" : "Wallet 1’s share balance"}</strong>
        <HintButton className="btn btn--primary btn--sm" type="button" reason={result === "loading" && "Wait for the testnet permission check to finish."} onClick={read}>
          Check decryption permissions
        </HintButton>
      </div>
      <div role="status">
        {result === "loading" ? "Reading permissions…" : result === "error" ? "Permissions unavailable. Try again." : result && (
          <MotionSwap swapKey={result.blockNumber.toString()} className="stack-xs">
            <div className="access-sample">
              {[...labels, "Public"].map((label, i) => (
                <div key={label}><span>{label}</span><strong data-allowed={result.flags[i]}>{result.flags[i] ? "Allowed" : "Off"}</strong></div>
              ))}
            </div>
            <div className="row-wrap">
              {!result.expected && <strong>Unexpected permissions. </strong>}
              <a className="accent-link" href={`https://testnet.bscscan.com/block/${result.blockNumber}`} target="_blank" rel="noreferrer">
                Block {result.blockNumber.toString()}
              </a>
              <span>Permission flags only · No decryption requested</span>
            </div>
          </MotionSwap>
        )}
      </div>
    </div>
  );
}
