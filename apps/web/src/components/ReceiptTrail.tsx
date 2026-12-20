import { useState } from "react";
import { ArrowRight, ExternalLink, Receipt } from "lucide-react";
import { Link } from "react-router-dom";
import { RUN_FOUR } from "../lib/proof-ledger";
import { DEPLOYMENTS, shortHex, txUrl } from "../lib/contracts";
import { MotionCollapse, MotionSwap } from "./MotionSwap";

const { runs, txHashes } = DEPLOYMENTS.cipherraise.evidence;
const total = RUN_FOUR.reduce((sum, step) => sum + step.receipts.length, 0);

const glyphs = {
    Raise: <>
      <path d="M16 27 46 14l18 8-29 13zM16 27v21l19 10 29-13V22M35 35v23" />
      <path className="facet" d="M35 35 16 27v21l19 10z" />
      <path d="m65 30-13 6v9l13-6zM56 39l2-1M32 9v16m-6-6 6 6 6-6" />
    </>,
    Launch: <>
      <path d="m15 38 25-12 25 12-25 13zM15 38v7l25 13 25-13v-7M40 51v7" />
      <path className="facet" d="m25 31 15 8 15-8v-9l-15-8-15 8z" />
      <path d="m25 22 15 8 15-8M40 30v9M40 21V3m-7 7 7-7 7 7M19 22v8m42-14v12" />
    </>,
    Shares: <>
      <path d="M40 19v9L20 38v8m20-18 20 10v8M40 28v24" />
      {[[40, 13], [20, 42], [60, 42], [40, 52]].map(([x, y]) => (
        <g key={`${x}:${y}`} transform={`translate(${x} ${y})`}>
          <path className="facet" d="M-10 0 0-5 10 0v6L0 11l-10-5z" />
          <path d="M-10 0 0 5 10 0M0 5v6" />
        </g>
      ))}
    </>,
    Trade: <>
      <path className="facet" d="m10 32 35-18v-6l22 4-22 18v-7L19 37z" />
      <path d="m70 34-35 18v6l-22-4 22-18v7l26-14zM13 54v5l22 4 35-18V34M35 58v5" />
    </>,
    Vault: <>
      <path className="facet" d="m15 21 18-9 32 14v30L47 65 15 51z" />
      <path d="m15 21 32 14 18-9M47 35v30M20 29l22 10v19L20 48zM54 37l6-3m-6 8 6-3" />
      <ellipse cx="31" cy="43" rx="5" ry="6" transform="rotate(-30 31 43)" />
      <path d="m31 43 6-3m-6 3 1 8" />
    </>,
    Dividends: <>
      <path d="M40 15v9L22 33v7m18-16 18 9v7M17 35l5 5 5-5m26 0 5 5 5-5" />
      {[[40, 10], [22, 49], [58, 49]].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path className="facet" d="M-13 0v8a13 6 0 0 0 26 0V0" />
          <ellipse rx="13" ry="6" />
          <path d="M-13 4a13 6 0 0 0 26 0" />
        </g>
      ))}
    </>,
};

function Milestone({ title }: { title: (typeof RUN_FOUR)[number]["title"] }) {
  return (
    <svg viewBox="0 0 80 80" stroke="currentColor" fill="var(--color-paper-2)" strokeWidth="1.6"
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path className="pedestal" d="M3 53 40 35l37 18-37 19zM3 58l37 19 37-19" />
      {glyphs[title]}
    </svg>
  );
}

export function ReceiptTrail() {
  const [index, setIndex] = useState(0);
  const [showRecovery, setShowRecovery] = useState(false);
  const step = RUN_FOUR[index];
  const last = index === RUN_FOUR.length - 1;
  return (
    <section className="receipt-trail stack-md" aria-labelledby="trail-title">
      <div className="row-between">
        <h2 className="wb-section__title" id="trail-title">From raise to dividend</h2>
        <Link to={`/raise/${runs.ev4.launcher}`} className="accent-link num">Run 4: {shortHex(runs.ev4.launcher)}</Link>
      </div>
      <div className="receipt-map" role="group" aria-label="Recorded milestones">
        {RUN_FOUR.map(({ title }, i) => (
          <button key={title} type="button" aria-pressed={i === index} aria-controls="milestone-receipts"
            data-traced={i < index} onClick={() => setIndex(i)}>
            <Milestone title={title} />
            <span><span className="num">0{i + 1}</span> {title}</span>
            {i < RUN_FOUR.length - 1 && <span className="receipt-wire" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div id="milestone-receipts" aria-live="polite">
        <div className="receipt-scene">
          <div className="stack-sm">
            <MotionSwap swapKey={index} className="stack-xs">
              <span className="receipt-count row-wrap">
                <Receipt size={16} aria-hidden="true" />
                {step.receipts.length} of {total} receipts
              </span>
              <h3 className="row-wrap">{step.route[0]} <ArrowRight aria-label="to" size={21} /> {step.route[1]}</h3>
              <p>{step.summary}</p>
            </MotionSwap>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setIndex(last ? 0 : index + 1)}>
              {last ? "Back to raise" : `Next: ${RUN_FOUR[index + 1].title}`} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          <MotionSwap swapKey={index}>
            <ol className="receipt-events" aria-label="BscScan transactions">
              {step.receipts.map(([label, key]) => (
                <li key={key}>
                  <a href={txUrl(txHashes[key])} target="_blank" rel="noreferrer">
                    {label}
                    <span className="num">{shortHex(txHashes[key])}</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ol>
          </MotionSwap>
        </div>
      </div>
      <div className="row-between">
        <p className="meta-txt">Run 4 confirms the claims, not the dividend amounts.</p>
        <Link className="accent-link meta-txt" to="/sandbox">Try the simulation</Link>
        <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showRecovery}
          onClick={() => setShowRecovery(!showRecovery)}>
          {showRecovery ? "Hide recovery paths" : "What if launch fails?"}
        </button>
      </div>
      <MotionCollapse open={showRecovery}>
        <section className="stack-sm" aria-label="Recovery paths">
          <h3>Recovery paths outside Run 4</h3>
          <dl className="recovery-paths">
            <div>
              <dt>Minimum missed</dt>
              <dd>Claim after finalization. <Link to={`/raise/${runs.ev2.launcher}`} className="accent-link">Run 2</Link>: all three wallets verified their restored balances.</dd>
            </div>
            <div>
              <dt>Close stalled</dt>
              <dd>Anyone can abort 7 days after close if still closing. Each wallet then claims. Testnet proof pending.</dd>
            </div>
            <div>
              <dt>Unwrap stalled</dt>
              <dd>No guaranteed exit. The launcher needs the full unwrapped quote before it can launch or abort.</dd>
            </div>
            <div>
              <dt>Quote received</dt>
              <dd>Anyone can abort an unlaunched raise 24 hours after finalization. <Link to={`/raise/${runs.abortLaunch.launcher}`} className="accent-link">Raise A</Link>: refund confirmed, balance not checked.</dd>
            </div>
          </dl>
        </section>
      </MotionCollapse>
    </section>
  );
}
