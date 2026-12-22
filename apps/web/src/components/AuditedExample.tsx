import { Check, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { auditedRun } from "../lib/audited-run";
import { addressUrl, shortHex } from "../lib/contracts";
import { Hint } from "./HintButton";

/** A real raise with a named auditor: what a visitor sees next to what the auditor could open. */
export function AuditedExample() {
  return (
    <section className="stack-sm audited-example" aria-labelledby="audited-title" data-testid="audited-example">
      <div className="row-between">
        <div className="with-hint">
          <h2 id="audited-title" className="wb-section__title">A raise with an auditor</h2>
          <Hint label="About this example">
            Run 15 on BSC Testnet, through this site. All wallets were ours and scripted. The check marks come from our recorded test,
            because a receipt cannot prove a private read.
          </Hint>
        </div>
        <a href={addressUrl(auditedRun.auditor)} target="_blank" rel="noreferrer" className="accent-link">
          Auditor <span className="num">{shortHex(auditedRun.auditor)}</span>
        </a>
      </div>
      <ul className="audited-rows">
        {auditedRun.wallets.map((wallet, i) => (
          <li key={wallet}>
            <span>Wallet {"ABC"[i]}</span>
            <span className="audited-rows__sealed"><span className="cipher-mask" aria-hidden="true" /><Lock size={14} aria-hidden="true" />Locked to you</span>
            <span className="audited-rows__read"><Check size={16} aria-hidden="true" />Auditor read it</span>
          </li>
        ))}
      </ul>
      <div className="row-wrap">
        <Link className="btn btn--secondary btn--sm" to={`/raise/${auditedRun.launcher}`}>Open the raise</Link>
        <Link className="btn btn--secondary btn--sm" to="/proof?row=auditor-read">See receipts</Link>
      </div>
    </section>
  );
}
