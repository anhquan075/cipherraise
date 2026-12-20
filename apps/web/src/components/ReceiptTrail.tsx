import { useState } from "react";
import { ArrowRight, ArrowRightLeft, ExternalLink, Layers, LockKeyhole, Send, Vault, Rocket } from "lucide-react";
import { SignalCore } from "./SignalCore";
import { Link } from "react-router-dom";
import { RUN_FOUR } from "../lib/proof-ledger";
import { DEPLOYMENTS, shortHex, txUrl } from "../lib/contracts";
import { MotionCollapse, MotionSwap } from "./MotionSwap";

const { runs, txHashes } = DEPLOYMENTS.cipherraise.evidence;
const marks = { Raise: LockKeyhole, Launch: Rocket, Shares: Layers, Trade: ArrowRightLeft, Vault, Dividends: Send };

export function ReceiptTrail() {
  const [index, setIndex] = useState(0);
  const [showRecovery, setShowRecovery] = useState(false);
  const step = RUN_FOUR[index];
  const Mark = marks[step.title];
  const last = index === RUN_FOUR.length - 1;
  return (
    <section className="receipt-trail stack-md" aria-labelledby="trail-title">
      <div className="row-between">
        <h2 className="wb-section__title" id="trail-title">From raise to dividend</h2>
        <Link to={`/raise/${runs.ev4.launcher}`} className="accent-link num">Run 4 · {shortHex(runs.ev4.launcher)}</Link>
      </div>
      <div className="receipt-rail" role="group" aria-label="Recorded milestones">
        {RUN_FOUR.map(({ title }, i) => (
          <button key={title} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            <span className="num">0{i + 1}</span>{title}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <MotionSwap swapKey={index} className="receipt-scene">
          <SignalCore><Mark size={56} /></SignalCore>
          <div className="stack-md">
            <h3 className="row-wrap">{step.route[0]} <ArrowRight aria-label="to" size={21} /> {step.route[1]}</h3>
            <p>{step.summary}</p>
            <div className="row-wrap">
              {step.receipts.map(([label, key]) => (
                <a key={key} className="accent-link row-wrap" href={txUrl(txHashes[key])} target="_blank" rel="noreferrer">
                  {label} <ExternalLink size={13} aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        </MotionSwap>
      </div>
      <p className="meta-txt">Local build with BSC Testnet wallets. No wallet needed to review.</p>
      <div className="row-between">
        <Link className="accent-link meta-txt" to="/sandbox">Try the simulation</Link>
        <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showRecovery}
          onClick={() => setShowRecovery(!showRecovery)}>
          {showRecovery ? "Hide recovery paths" : "What if launch fails?"}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setIndex(last ? 0 : index + 1)}>
          {last ? "Back to raise" : `Next: ${RUN_FOUR[index + 1].title}`} <ArrowRight size={15} aria-hidden="true" />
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
