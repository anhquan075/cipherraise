import { useState } from "react";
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
      <p className="meta-txt">Wallet cap simulation. Both examples start with the same balance, public address and room in the pool.</p>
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
                    <p className="num">Credit: hidden / {walletCap} cUSD</p>
                    <p className="meta-txt">Wallet balance hidden</p>
                  </>
                )}
              </div>
            );
          })}
        </MotionSwap>
      </div>
      <p>{holder
        ? "The first transfer fits exactly. The second exceeds the cap, so the entire transfer returns automatically. No refund claim is needed."
        : "Both receipts confirm execution. Neither shows how much was credited. Switch to Holder view to compare."}</p>
    </section>
  );
}
