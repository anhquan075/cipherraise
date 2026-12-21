import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, LockKeyhole } from "lucide-react";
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
      <p className="meta-txt">Simulation · No wallet needed. Each example starts with 200 cUSD credited toward a 500 cUSD cap.</p>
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
                    <p className="num">Credit: {privateView.before} → {privateView.after} / {walletCap} cUSD</p>
                    <p className="meta-txt">Wallet: {privateView.start} → {privateView.balance} cUSD</p>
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
        <p>{holder
          ? "Only 300 cUSD of room remained. The contract returned all 350 cUSD."
          : "Both transfers succeeded. The public receipts don’t show how much counted."}</p>
        <Link className={holder ? "btn btn--primary btn--sm" : "accent-link"} to="/proof?run=10">Trace the Flap launch on testnet</Link>
      </div>
    </section>
  );
}
