import { useState } from "react";
import { Eye, Lock } from "lucide-react";
import { CLOSE_CASES, closeExample, type CloseCase } from "../lib/close-example";
import { DetailRows } from "./DetailRows";
import { Hint } from "./HintButton";
import { MotionSwap } from "./MotionSwap";

const money = (n: number) => `${n.toLocaleString("en-US")} cUSD`;

/** The four ways a close can end, with only what becomes public. The two failures show the same thing on purpose. */
export function CloseOutcomes() {
  const [key, setKey] = useState<CloseCase>("met");
  const { met, opened, pool, back } = closeExample(key);
  return (
    <section className="stack-md" aria-labelledby="close-heading" data-testid="close-outcomes">
      <div className="row-between">
        <h2 id="close-heading" className="with-hint">
          What does the close reveal?
          <Hint label="About the example">Example raise: minimum 2,000 cUSD, cap 3,000 cUSD, at least three wallets.</Hint>
        </h2>
        <div className="seg-group" role="group" aria-label="How the raise ends">
          {CLOSE_CASES.map((c) => (
            <button key={c.key} type="button" className="seg-btn" aria-pressed={c.key === key} onClick={() => setKey(c.key)}>{c.label}</button>
          ))}
        </div>
      </div>
      <div aria-live="polite">
        <MotionSwap swapKey={key} className="cap-examples">
          <div className="stack-sm">
            <strong className="row-wrap"><Eye size={16} aria-hidden="true" />Everyone sees</strong>
            <DetailRows rows={[["Opened", met ? money(opened) : "0"], ["Result", met ? "Token launches" : "Refunds open"], ["Into the pool", money(pool)]]} />
          </div>
          <div className="stack-sm">
            <strong className="row-wrap"><Lock size={16} aria-hidden="true" />Stays encrypted</strong>
            <DetailRows rows={[
              ["Each amount", "Always"],
              ...(met ? (back ? [["Each return", `Part of ${money(back)}`]] : []) : [["Real total", "Never opened"], ["Wallets counted", "Never opened"]]) as [string, string][],
            ]} />
          </div>
        </MotionSwap>
      </div>
    </section>
  );
}
