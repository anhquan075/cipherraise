import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Eye, LockKeyhole, RotateCcw, Gauge } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { capExample } from "../lib/cap-example";
import { MotionSwap } from "./MotionSwap";

export function CapComparison() {
  const [holder, setHolder] = useState(false);
  return (
    <section className="stack-md" aria-labelledby="cap-heading">
      <div className="row-between">
        <h2 id="cap-heading">Did both transfers count?</h2>
        <div className="seg-group" role="group" aria-label="Cap comparison view">
          <button type="button" className="seg-btn" aria-pressed={!holder} onClick={() => setHolder(false)}>Public view</button>
          <button type="button" className="seg-btn" aria-pressed={holder} onClick={() => setHolder(true)}>Holder view</button>
        </div>
      </div>
      <FactStrip label="Simulation settings" items={[
        [Gauge, "Simulation · 500 cUSD cap"],
        [RotateCcw, "Starting credit per example · 200 cUSD"],
      ]} />
      <div aria-live="polite">
        <MotionSwap swapKey={Number(holder)} className="cap-examples">
          {[300, 350].map((amount, index) => {
            const { walletCap, receipt, privateView } = capExample(amount, holder);
            return (
              <div key={index} className="stack-sm">
                <div className="row-between">
                  <span className="num">Transfer {index + 1}</span>
                  <span className="row-wrap ok-txt"><CheckCircle2 size={15} aria-hidden="true" />{receipt}</span>
                </div>
                {privateView ? (
                  <>
                    <strong>{privateView.sent} cUSD · {privateView.result}</strong>
                    <div className="cap-track" aria-hidden="true">
                      <span style={{ width: `${100 * privateView.before / walletCap}%` }} />
                      <span style={{ width: `${100 * (privateView.after - privateView.before) / walletCap}%` }} />
                    </div>
                    <dl className="cap-balances">
                      <div><dt>Credit</dt><dd>{privateView.before} → {privateView.after} cUSD</dd></div>
                      <div><dt>Wallet</dt><dd>{privateView.start} → {privateView.balance} cUSD</dd></div>
                    </dl>
                  </>
                ) : (
                  <>
                    <strong className="row-wrap"><LockKeyhole size={16} aria-hidden="true" />Credit encrypted</strong>
                    <div className="cap-track cap-track--hidden" aria-hidden="true" />
                  </>
                )}
              </div>
            );
          })}
        </MotionSwap>
      </div>
      <div className="row-between">
        {holder
          ? <FactStrip label="Result" items={[[CheckCircle2, "1 accepted"], [RotateCcw, "1 over cap"]]} />
          : <FactStrip label="Public result" items={[[Eye, "2 receipts"], [LockKeyhole, "Credits hidden"]]} />}
        <Link className={holder ? "btn btn--primary btn--sm" : "accent-link"} to="/proof?run=10">Trace the Flap launch on testnet</Link>
      </div>
    </section>
  );
}
