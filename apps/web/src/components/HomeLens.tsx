import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { ObserverYouLens } from "./ObserverYouLens";
import { MotionSwap } from "./MotionSwap";

/** Example figures only. They match the sandbox walkthrough and stand for no real wallet or raise. */
const EXAMPLE_ADDRESS = "0x7a3f00000000000000000000000000000000c91d";

/**
 * The same wallet as an observer and as the wallet itself see it, with a toggle to decrypt. It lets a visitor try the
 * point of the page without a wallet: the address stays in the clear, the amounts are redacted until decrypted.
 */
export function HomeLens() {
  const [open, setOpen] = useState(false);
  const rows = [
    { label: "Contributed", value: open ? "1,250" : null },
    { label: "cUSD", value: open ? "3,750" : null },
    { label: "cDEMO share", value: open ? "1,250" : null },
  ];

  return (
    <div className="raise-card home-lens" data-testid="home-lens">
      <h3 className="raise-card__title">Same wallet, two readers</h3>
      <MotionSwap swapKey={open ? "open" : "sealed"}>
        <ObserverYouLens address={EXAMPLE_ADDRESS} rows={rows} idleHint="" youLabel="Wallet" />
      </MotionSwap>
      <div className="row-between">
        <button type="button" className="btn btn--secondary btn--sm" aria-pressed={open} onClick={() => setOpen((v) => !v)}>
          {open ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
          <span>{open ? "Seal again" : "Decrypt as this wallet"}</span>
        </button>
        <span className="meta-txt">Example data</span>
      </div>
    </div>
  );
}
