import { HintButton } from "./HintButton";
import { useState } from "react";
import { Check, ScanLine } from "lucide-react";
import { addressUrl, shortHex } from "../lib/contracts";
import { checkPermissions, checkRecordedRun, quoteRate, runFourPool, runSevenBudget, runEightBudget, type RecordedRun } from "../lib/recorded-check";
import { MotionCollapse, MotionSwap } from "./MotionSwap";
import { flapDemo } from "../lib/flap-demo";

const outcomes = {
  2: "Three refund events matched encrypted transfers to the original wallets.",
  4: "10 receipts matched: contributions, launch, shares, both trades, vault sync and dividends.",
  7: "10 receipts matched: contributions, sell-out, shares and returned quote.",
  8: "11 receipts matched, including factory creation, sell-out and returns. The v1.3 settings hash matches the preset.",
  10: "23 receipts matched from creation through all five dividend claims.",
};

export function RecordedCheck({ run, primary = false }: { run: RecordedRun; primary?: boolean }) {
  const [state, setState] = useState<"idle" | "pending" | "matched" | "mismatch" | "network" | "unavailable">("idle");
  const [progress, setProgress] = useState({ count: 0, backup: false });
  const total = run === 2 ? 3 : run === 8 ? 11 : run === 10 ? 23 : 10;
  const pool = run === 10 ? flapDemo.pool : runFourPool;
  const messages = {
    idle: "Check public events without a wallet. Private amounts stay encrypted.",
    pending: progress.backup ? "Retrying on a second BSC Testnet node..." : "Reading BSC Testnet receipts...",
    matched: `${outcomes[run]} This public check cannot verify private amounts.`,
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
    <div className="stack-sm">
      <div className="row-wrap recorded-check">
        <HintButton type="button" className={`btn btn--sm ${primary && state !== "matched" ? "btn--primary" : "btn--secondary"}`}
          onClick={check} reason={state === "pending" && messages.pending} aria-busy={state === "pending"}>
          {state === "matched" ? <Check size={16} aria-hidden="true" /> : <ScanLine size={16} aria-hidden="true" />}
          {state === "pending" ? `Checking ${progress.count} of ${total}` :
            state === "matched" ? `Run ${run} matched · Recheck` :
            state === "idle" ? `Check Run ${run} on chain` : `Retry Run ${run}`}
        </HintButton>
        <div role="status" className={state === "matched" ? "ok-txt" : "meta-txt"}>
          <MotionSwap swapKey={state}>{messages[state]}</MotionSwap>
        </div>
      </div>
      {run !== 2 && <MotionCollapse open={state === "matched"} className="stack-md">
        {run === 4 || run === 10 ? (
          <p className="meta-txt">
            The Portal logged the launched token. Wallet {run === 10 ? "D" : "C"} bought and sold through{" "}
            <a className="accent-link" href={addressUrl(pool)} target="_blank" rel="noreferrer">
              pool {shortHex(pool)}
            </a>{" "}
            before the vault recorded new revenue. This sequence does not establish where every tax payment came from.
          </p>
        ) : <BudgetBreakdown run={run} />}
        <PermissionSample run={run} />
      </MotionCollapse>}
    </div>
  );
}

function BudgetBreakdown({ run }: { run: 7 | 8 }) {
  const { total, leftoverWei } = run === 8 ? runEightBudget : runSevenBudget;
  const budget = total * quoteRate;
  return (
    <div className="stack-xs">
      <h3>Where the WBNB went</h3>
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
      <p className="meta-txt">
        The launcher rewrapped {String(leftoverWei / quoteRate)} whole cWBNB base units. Each claim rounds down separately.
        For example, a fictional 25% stake in a 19-unit return gets 4 units, not 4.75. The remainder stays in the contract.
      </p>
    </div>
  );
}

function PermissionSample({ run }: { run: Exclude<RecordedRun, 2> }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkPermissions>> | "loading" | "error" | null>(null);
  const flap = run === 4 || run === 10;
  const labels = flap ? ["Relayer A", "Holder B", "Wallet C"] : ["Holder 1", "Wallet 2", "Wallet 3"];
  if (run === 10) labels.push("Wallet D", "Wallet E");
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
    <div className="stack-xs">
      <div className="row-wrap">
        <HintButton className="btn btn--primary btn--sm" type="button" reason={result === "loading" && "Wait for the testnet permission check to finish."} onClick={read}>
          Check decryption permissions
        </HintButton>
        <span className="meta-txt">{flap ? "B’s cumulative dividend" : "Wallet 1’s share balance"}</span>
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
              </a> · {labels.length} wallet permissions and the public flag only. No decryption requested.
            </p>
          </MotionSwap>
        )}
      </div>
    </div>
  );
}
