import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { CircleCheck, CircleDashed, CircleX, Download, RefreshCw } from "lucide-react";
import { Hint } from "../components/HintButton";
import { addressUrl } from "../lib/contracts";
import { pendingJudgeChecks, runJudgeChecks, type JudgeCheck } from "../lib/judge-checks";
import { getRpcMode } from "../lib/nym-transport";
import { usePageMeta } from "../lib/use-page-meta";

const REPO = "https://github.com/anhquan075/cipherraise/blob/main";
const ICONS = { pass: CircleCheck, fail: CircleX, skipped: CircleDashed, pending: CircleDashed };

/** Results of longer runs in the repository. The page cannot repeat these, so it links to them. */
const MEASURED = [
  { fact: "16 of 16 contracts verified", note: "Their published source matches the chain.", link: "README.md" },
  { fact: "66 planted bugs, all caught", note: "We break the contracts on purpose and our tests notice.", link: "scripts/seeded-bugs.py" },
  { fact: "About half of Zama's limit at most", note: "27% of its cost limit and 51% of its depth limit.", link: "contracts/test" },
  { fact: "No exploitable high or medium finding", note: "From a scanning tool we triaged, not an outside auditor.", link: "docs/security-audit.md" },
];

const says = ({ status, answer }: JudgeCheck) => ({
  pass: answer,
  fail: "This did not hold. Open the details to see what came back.",
  skipped: "Not checked. BSC Testnet did not answer.",
  pending: "Asking BSC Testnet…",
})[status];

export function Judges() {
  usePageMeta("Judge checks", "Five questions about CipherRaise, answered live by BSC Testnet. No wallet needed.");
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [checks, setChecks] = useState<JudgeCheck[]>(pendingJudgeChecks);
  const [checkedAt, setCheckedAt] = useState<Date>();
  const [running, setRunning] = useState(false);
  const nym = getRpcMode() === "nym";

  const run = useCallback(async () => {
    if (!client || nym) return;
    setRunning(true);
    setChecks(pendingJudgeChecks());
    setChecks(await runJudgeChecks(client));
    setCheckedAt(new Date());
    setRunning(false);
  }, [client, nym]);

  useEffect(() => void run(), [run]);

  const held = checks.filter(({ status }) => status === "pass").length;

  function download() {
    const payload = {
      schema: "cipherraise-judge-verification/v1",
      checkedAt: checkedAt?.toISOString() ?? null,
      chainId: bscTestnet.id,
      rpcMode: getRpcMode(),
      sourcifyVerifiedContracts: 16,
      hcuLimitVersion: "v0.5.0",
      peakTxHcu: 5_445_224,
      peakDepthHcu: 2_559_064,
      slitherConfirmedHighMedium: 0,
      checks,
    };
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "cipherraise-judge-verification.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="container section-pad-tight stack-lg" data-testid="judges-page">
      <header className="stack-sm">
        <h1>Judge checks</h1>
        <p className="lead with-hint">Five questions, answered live by BSC Testnet. No wallet needed.
          <Hint label="About these checks">
            Your browser asks the chain directly and sends no transaction. Amounts are encrypted. Wallet addresses are public.
          </Hint>
        </p>
      </header>

      <section className="stack-sm" aria-labelledby="live-checks">
        <div className="row-between">
          <h2 id="live-checks" role="status">
            {nym ? "Live checks are off in Nym mode" : checkedAt && !running ? `${held} of ${checks.length} hold right now` : "Checking now"}
          </h2>
          <div className="row-wrap">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => void run()} disabled={running || nym}>
              <RefreshCw size={14} aria-hidden="true" /> Check again
            </button>
            <button type="button" className="btn btn--ghost btn--sm" data-testid="download-judge-receipt" onClick={download} disabled={!checkedAt}>
              <Download size={14} aria-hidden="true" /> Download results
            </button>
          </div>
        </div>
        <ol className="check-list">
          {checks.map((check) => {
            const Icon = ICONS[check.status];
            return (
              <li key={check.id} className="check" data-status={check.status}>
                <Icon size={22} className="check__icon" aria-hidden="true" />
                <div className="stack-xs">
                  <h3>{check.question}</h3>
                  <p>{says(check)}</p>
                  <details className="advanced meta-txt">
                    <summary>Chain answer</summary>
                    <p className="check__raw">{check.detail || "Nothing yet."}</p>
                    <a href={addressUrl(check.address)} target="_blank" rel="noreferrer" className="accent-link">Open the contract on BscScan</a>
                  </details>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="stack-sm" aria-labelledby="measured">
        <h2 id="measured">Measured in the code</h2>
        <ul className="fact-list">
          {MEASURED.map(({ fact, note, link }) => (
            <li key={fact}>
              <a className="accent-link" href={`${REPO}/${link}`} target="_blank" rel="noreferrer"><strong>{fact}</strong></a>
              <span className="meta-txt">{note}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="row-wrap">
        <Link to="/guest" className="btn btn--primary">Try a raise yourself</Link>
        <Link to="/proof" className="btn btn--secondary">See every transaction</Link>
      </div>
    </div>
  );
}
