import { Link } from "react-router-dom";
import { Check, RotateCcw } from "lucide-react";
import { shortHex } from "../lib/contracts";

export type RaiseLoadFailure = {
  kind: "invalid" | "not-contract" | "untrusted" | "network" | "other";
  message: string;
};

/** Milestones for the read batches. Settlement checks can overlap the quote reads. */
export const RAISE_LOAD_STEPS = [
  { title: "Reading the launcher", detail: "name, caps, deadline and lifecycle state" },
  { title: "Reading the quote token", detail: "payment token and launcher settings" },
  { title: "Checking what can happen next", detail: "whether it can close, launch or be aborted" },
] as const;

/**
 * Shown while the launcher's on-chain state is being read. The steps are the page's real reads, so the one that is
 * running is the one the RPC is answering, not a timer. Below them sits a faint outline of the page, so nothing
 * jumps when it arrives.
 *
 * The idea of a status row that follows real progress comes from the loader components PODIE lists; none of their
 * code is used, because the Lattice Status Loader's licence forbids redistributing it, ported or not.
 */
export function RaiseLoadSkeleton({ stage, address }: { stage: number; address?: string }) {
  const current = RAISE_LOAD_STEPS[Math.min(stage, RAISE_LOAD_STEPS.length - 1)];
  return (
    <div className="section-pad-tight container" role="status" aria-live="polite" aria-busy="true">
      <div className="raise-head">
      <div className="well load-panel">
        <div className="stack-xs">
          <h1 className="load-panel__title">Reading this raise from BSC Testnet</h1>
          <p className="meta-txt num">{address ? `Launcher ${shortHex(address)}` : "Launcher"}</p>
        </div>
        <ol className="load-steps">
          {RAISE_LOAD_STEPS.map((step, index) => {
            const status = index < stage ? "done" : index === stage ? "active" : "waiting";
            return (
              <li key={step.title} className="load-step" data-status={status}>
                <span className="load-step__mark" aria-hidden="true">
                  {status === "done" && <Check size={14} />}
                </span>
                <span className="load-step__text">
                  <span className="load-step__title">{step.title}</span>
                  <span className="load-step__detail">{step.detail}</span>
                </span>
                {status === "active" && <span className="load-step__bar" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
        <span className="visually-hidden">{current.title}</span>
      </div>
      </div>
    </div>
  );
}

/** Shown when the launcher cannot be read. Says what happened in plain words and offers a way forward. */
export function RaiseLoadError({
  failure,
  address,
  onRetry,
}: {
  failure: RaiseLoadFailure;
  address: string | undefined;
  onRetry: () => void;
}) {
  let title = "Could not load this raise";
  let body = failure.message;
  if (failure.kind === "invalid") {
    title = "That is not a valid raise address";
    body = "A raise address starts with 0x and has 42 characters. Check the link you were given, or press / to search by address.";
  } else if (failure.kind === "not-contract") {
    title = "No raise found at this address";
    body = `Nothing from CipherRaise lives at ${address ? shortHex(address) : "this address"} on BSC Testnet. Check the address, or open one of the verified runs on the home page.`;
  } else if (failure.kind === "untrusted") {
    title = "Not a CipherRaise raise";
    body = `${failure.message} The contract at ${address ? shortHex(address) : "this address"} could send your funds anywhere, so this page shows no controls for it. Do not approve or send anything to it.`;
  }
  const canRetry = failure.kind === "network" || failure.kind === "other";

  return (
    <div className="section-pad-tight container">
      <div className="well stack-md state-panel" role="alert">
        <h1 className="state-title">{title}</h1>
        <p className="lead">{body}</p>
        <div className="row-wrap">
          {canRetry && (
            <button type="button" className="btn btn--primary" onClick={onRetry}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>Try again</span>
            </button>
          )}
          <Link to="/" className={canRetry ? "btn btn--secondary" : "btn btn--primary"}>
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
