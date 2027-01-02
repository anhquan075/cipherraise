import type { ReactNode } from "react";
import { Clock3 } from "lucide-react";
import type { PostDeadlineInspection } from "../lib/post-deadline-steps";
import { keeperNote } from "../lib/keeper-note";
import { refundReason } from "../lib/recovery";
import { MotionSwap } from "./MotionSwap";
import type { RaiseSnapshot } from "./RaiseStatus";
import { Hint } from "./HintButton";

/**
 * The first card of the rail: the sentence for what this raise is doing now, and the one step it can take next.
 * `children` carries the actions and the connect prompt.
 */
export function RaiseNextStep({ data, step, templateIssue, children }: {
  data: RaiseSnapshot; step: PostDeadlineInspection | null; templateIssue?: string | null; children?: ReactNode;
}) {
  const pending = step?.nextAction === "finalize-unwrap";
  const available = step?.canAbortLaunch || step?.canAbortStalledClose;
  const abortDate = step?.abortAt ? new Date(Number(step.abortAt) * 1000) : null;
  const headline = data.state === 2 && step?.finalizedAt !== undefined
    ? `${refundReason(step.finalizedAt, data.revealedTotal, data.minRaise, { sealed: data.sealsFailures, crowdFailed: data.crowdFailed, priced: data.priced })}. Refunds are open.` :
    step?.nextAction === "close" ? "Contributions closed. Start settlement." :
    step?.nextAction === "confirm-crowd" ? "Confirm minimum material contributors before revealing the pool total." :
    step?.nextAction === "finalize" ? data.priced ? "Open the final price. If no price filled, two zeros open instead." : (data.sealsFailures ? "Publish the result. A failed raise opens a zero, not its total." : "Publish the pool total to determine whether the raise met its minimum.") :
    pending ? "Complete the unwrap to fund the launch." :
      templateIssue ? templateIssue :
      step?.nextAction === "launch" ? "Quote received. Ready to launch." :
      data.state === 2 ? (data.crowdFailed ? "Minimum crowd not met. Refunds are open." : "Refunds are open.") : data.state === 4 ? "Token launched." :
      data.state === 0 && step ? "Sealed contributions are open." : "Check the current state before signing.";
  const keeper = templateIssue ? undefined : keeperNote(data, step?.nextAction);
  return (
    <section className="raise-card raise-next" aria-labelledby="raise-next-title" data-testid="raise-next-step">
      <h2 id="raise-next-title" className="raise-card__title">
        Next step
      </h2>
      <div className="raise-card__body">
        <MotionSwap swapKey={`${headline}:${available}`} className="stack-sm">
          <p className="raise-next__line">{headline}</p>
          {keeper && <p className="meta-txt" data-testid="keeper-note">{keeper}</p>}
          {abortDate && (
            <div className="notice-band stack-xs" role="note">
              <span className="row-wrap label-txt"><Clock3 size={15} aria-hidden="true" />
                {available ? "Abort available" : pending ? "Time condition only" : "Earliest abort"}
              </span>
              <time className="num meta-txt" dateTime={abortDate.toISOString()}>{abortDate.toUTCString()}</time>
              <p className="meta-txt with-hint">
                {pending && !available ? "Depends on the token wrapper" : `Anyone can cancel ${available ? "now" : "from this time"}`}
                <Hint label="About cancelling">{pending && !available
                  ? "Legacy wrappers require the full quote to arrive before aborting. Cancellable v2 wrappers unlock abortLaunch() (cancelUnwrap) after 24 h."
                  : `This cancels the ${data.state === 1 || data.state === 5 ? "stalled close" : "pending launch"}. Each contributor then claims a refund.`}</Hint>
              </p>
            </div>
          )}
          {!step && [0, 1, 3, 5].includes(data.state) && <p className="meta-txt">Step unavailable. Refresh before acting.</p>}
          {data.priced && (data.state === 1 || data.state === 3) && (
            <p className="meta-txt" data-testid="price-wait">If the final price is above yours, your money comes back with the claim after launch.</p>
          )}
          {data.state === 2 && <p className="meta-txt">Claim once per wallet, then check Your balances.</p>}
        </MotionSwap>
        {children}
      </div>
    </section>
  );
}
