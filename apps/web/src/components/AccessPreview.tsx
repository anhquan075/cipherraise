import { useState } from "react";
import { Calculator, Eye, KeyRound, Lock, Wallet } from "lucide-react";
import { MotionSwap } from "./MotionSwap";

const roles = ["Public", "Holder", "Auditor"] as const;
type Role = typeof roles[number];

export function AccessPreview({ initialRole = "Public" }: { initialRole?: Role }) {
  const [role, setRole] = useState<Role>(initialRole);
  const privateRows = [
    ["Credits & refunds", role === "Auditor" ? "All wallets" : "Own wallet"],
    ["Token shares", "Own wallet"],
    ["Tax dividends", "Own wallet"],
  ];
  return (
    <section className="stack-sm access-preview" aria-label="Example Flap permissions">
      <div className="row-between">
        <h2 className="wb-section__title">Who can read what?</h2>
        <div className="seg-group" role="group" aria-label="Preview access as">
          {roles.map(name => (
            <button key={name} type="button" className="seg-btn" aria-pressed={role === name}
              onClick={() => setRole(name)}>{name}</button>
          ))}
        </div>
      </div>
      <div className="privacy-split">
        <div className="privacy-split__col" data-kind="encrypted" aria-live="polite" aria-atomic="true">
          <div className="privacy-split__head">
            <Lock size={16} aria-hidden="true" />
            Encrypted by Zama · {role === "Auditor" ? "Named auditor" : role}
          </div>
          <MotionSwap swapKey={role}>
            <dl className="privacy-split__list">
              {privateRows.map(([field, scope], index) => {
                const inferred = role === "Auditor" && index > 0;
                const Icon = inferred ? Calculator : role === "Holder" ? Wallet : KeyRound;
                return (
                  <div className="privacy-split__item" key={field}>
                    <dt>{field}</dt>
                    <dd>{role === "Public" ? <>
                      <span className="cipher-mask" aria-hidden="true" />Locked
                    </> : <>
                      <Icon size={15} aria-hidden="true" />{inferred ? "Can infer" : scope}
                    </>}</dd>
                  </div>
                );
              })}
            </dl>
          </MotionSwap>
        </div>
        <div className="privacy-split__col">
          <div className="privacy-split__head"><Eye size={16} aria-hidden="true" />Public on BSC</div>
          <ul className="privacy-split__list">
            <li className="privacy-split__item">Wallet addresses and timing</li>
            <li className="privacy-split__item">Wrap and unwrap amounts</li>
            <li className="privacy-split__item">Pool total after close</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
