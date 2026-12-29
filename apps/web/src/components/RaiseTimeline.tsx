import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ExternalLink } from "lucide-react";
import { shortHex, txUrl } from "../lib/contracts";
import { actionLabels, type RaiseReceipt } from "../lib/raise-receipts";
import { recordedSteps, stages, workflow, type Stage } from "../lib/raise-workflow";
import type { PostDeadlineActionKind } from "../lib/post-deadline-steps";
import type { RaiseSnapshot } from "./RaiseStatus";
import { Hint } from "./HintButton";

const tips: Record<Stage, string> = {
  Fund: "Wrap your tokens, then send an encrypted contribution before the deadline.",
  Close: "After the deadline, anyone can close the raise.",
  Finalize: "Publish the result. A raise that missed a minimum moves to refunds.",
  Unwrap: "Complete the unwrap so the launcher can receive the quote tokens.",
  Launch: "Launch the token once the quote arrives.",
  Claim: "Use the contributing wallet to check your share and any proceeds.",
  Refund: "Use the original wallet to claim a refund.",
};

/** The two steps a raise with hidden price limits does differently, and what its claim pays. */
const priceTips: Partial<Record<Stage, string>> = {
  Fund: "Wrap tokens, set your highest price, then send your amount.",
  Finalize: "Open the final price. If no price filled, refunds open.",
  Claim: "Claim tokens, money back, or both with the contributing wallet.",
};

/** A large raise records a receipt per wallet, so the list starts with this many. */
const FIRST_RECEIPTS = 9;

function ReceiptLink({ label, hash }: { label: string; hash: string }) {
  return (
    <a className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">
      {label} <span className="raise-mono">{shortHex(hash)}</span><ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

export function RaiseTimeline({ data, next, receipts, onRecheck }: {
  data: RaiseSnapshot;
  next?: PostDeadlineActionKind;
  receipts: RaiseReceipt[];
  onRecheck: (entry: RaiseReceipt) => void;
}) {
  const { path, current } = workflow(data.state, next, data.totalFinalized, data.revealedTotal >= data.minRaise);
  const recorded = recordedSteps(data.address);
  const entries = (stage: Stage) => receipts.filter(tx => {
    if (data.state !== 2 && tx.action === "abortLaunch") return stage === "Launch";
    if (data.state !== 2 && tx.action === "abortStalledClose") return stage === "Finalize";
    return stages[stage].some(action => action === tx.action);
  });
  const latest = receipts.at(-1);
  const [selection, setSelection] = useState<{ stage: Stage; latest?: RaiseReceipt }>();
  const selected = selection && selection.latest === latest && path.includes(selection.stage)
    ? selection.stage : path.find(stage => latest && entries(stage).includes(latest))
      ?? (data.state === 4 && recorded.Launch ? "Launch" : current);
  const mine = entries(selected);
  const past = recorded[selected] ?? [];
  const [expanded, setExpanded] = useState<Stage>();
  const shown = expanded === selected ? past : past.slice(0, FIRST_RECEIPTS);
  return (
    <div className="timeline-wrap">
      <div className="timeline-heading">
        <h2>Raise workflow</h2>
        <span className="meta-txt">BSC Testnet · Step {path.indexOf(current) + 1} of {path.length}</span>
      </div>
      <ol className="timeline" aria-label="Raise workflow" data-testid="raise-timeline">
        {path.map((stage, index) => {
          const done = index < path.indexOf(current);
          const count = entries(stage).length + (recorded[stage]?.length ?? 0);
          return (
            <li key={stage} className="timeline__item" data-status={done ? "done" : current === stage ? "current" : "upcoming"}
              aria-current={current === stage ? "step" : undefined}>
              <button type="button" aria-pressed={selected === stage} aria-controls="step-receipts"
                onClick={() => setSelection({ stage, latest })}>
                <span className="timeline__mark num" aria-hidden="true">{done ? <Check size={12} /> : index + 1}</span>
                <span className="timeline__label">{stage}</span>
                <span className="timeline__count">{count ? `${count} tx` : current === stage ? "Now" : done ? "Past" : "Later"}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <section id="step-receipts" aria-label={`${selected} evidence`} aria-live="polite" className="step-receipts">
        <strong>{mine.length || past.length ? `${selected} · BscScan` : selected}</strong>
        {mine.length > 0 && <>
          <span className="meta-txt">Your wallet in this tab</span>
          {mine.slice().reverse().map(tx => (
            <div className="row-wrap" key={tx.hash}>
              {tx.status === "confirmed" ? <ReceiptLink label={actionLabels[tx.action]} hash={tx.hash} />
                : <span>{actionLabels[tx.action]} <span className="raise-mono" title={tx.hash}>{shortHex(tx.hash)}</span></span>}
              <span className={tx.status === "confirmed" ? "ok-txt" : "meta-txt"}>{tx.status}</span>
              {tx.status === "unverified" && <button type="button" className="btn btn--secondary btn--sm"
                onClick={() => onRecheck(tx)}>Check receipt</button>}
            </div>
          ))}
        </>}
        {past.length > 0 && <>
          <span className="meta-txt with-hint">Recorded run · {past.length} {past.length === 1 ? "transaction" : "transactions"}
            <Hint label="About these receipts">Receipts show transactions, not private amounts or credited balances.</Hint>
          </span>
          <ul className="receipt-grid">
            {shown.map(([label, hash]) => <li key={hash}><ReceiptLink label={label} hash={hash} /></li>)}
          </ul>
          {past.length > FIRST_RECEIPTS && (
            <button type="button" className="btn btn--secondary btn--sm" aria-expanded={shown.length === past.length}
              onClick={() => setExpanded(expanded === selected ? undefined : selected)}>
              {shown.length === past.length ? "Show fewer" : `Show all ${past.length} transactions`}
            </button>
          )}
        </>}
        {past.length > 0 && selected === "Launch" && data.state === 4 && (
          <p className="meta-txt">
            <Link className="accent-link" to={data.launcherKind === "openfour" ? "/create?target=fourmeme" : "/create"}>
              Start a new testnet raise
            </Link>
          </p>
        )}
        {!mine.length && !past.length && <p className="meta-txt">
          {path.indexOf(selected) < path.indexOf(current) ? "No receipt saved in this tab for this step."
            : data.priced && selected in priceTips ? priceTips[selected] : tips[selected]}
        </p>}
      </section>
    </div>
  );
}
