import type { ReactNode } from "react";
import { Clock3 } from "lucide-react";
import type { PostDeadlineInspection } from "../lib/post-deadline-steps";
import { refundReason } from "../lib/recovery";
import { MotionSwap } from "./MotionSwap";
import { RAISE_NEXT_STEP } from "./RaiseTimeline";
import type { RaiseSnapshot } from "./RaiseStatus";

/**
 * The first card of the rail: the sentence for what this raise is doing now, and the one step it can take next.
 * `children` carries the actions and the connect prompt.
 */
export function RaiseNextStep({ data, step, children }: {
  data: RaiseSnapshot; step: PostDeadlineInspection | null; children?: ReactNode;
}) {
  const pending = step?.nextAction === "finalize-unwrap";
  const available = step?.canAbortLaunch || step?.canAbortStalledClose;
  const abortDate = step?.abortAt ? new Date(Number(step.abortAt) * 1000) : null;
  const headline = data.state === 2 && step?.finalizedAt !== undefined
    ? `${refundReason(step.finalizedAt, data.revealedTotal, data.minRaise)}. Refunds are open.` :
    step?.nextAction === "close" ? "Contributions closed. Start settlement." :
    pending ? "Waiting for the quote to unwrap." :
      step?.nextAction === "launch" ? "Quote received. Ready to launch." : RAISE_NEXT_STEP[data.state];
  return (
    <section className="raise-card raise-next" aria-labelledby="raise-next-title" data-testid="raise-next-step">
      <h2 id="raise-next-title" className="raise-card__title">
        Next step
      </h2>
      <div className="raise-card__body">
        <MotionSwap swapKey={`${headline}:${available}`} className="stack-sm">
          <p className="raise-next__line">{headline}</p>
          {abortDate && (
            <div className="notice-band stack-xs" role="note">
              <span className="row-wrap label-txt"><Clock3 size={15} aria-hidden="true" />
                {available ? "Abort available" : pending ? "Time condition only" : "Earliest abort"}
              </span>
              <time className="num meta-txt" dateTime={abortDate.toISOString()}>{abortDate.toUTCString()}</time>
              <p className="meta-txt">{pending
                ? "No guaranteed exit. Neither launch nor abort can proceed until the full quote arrives, even after this time."
                : `Anyone can cancel the ${data.state === 1 ? "stalled close" : "pending launch"} ${available ? "now" : "from this time"}. Each contributor then claims a refund.`}</p>
            </div>
          )}
          {!step && (data.state === 1 || data.state === 3) && <p className="meta-txt">Recovery status unavailable. Refresh before acting.</p>}
          {data.state === 2 && <p className="meta-txt">Claim once per wallet. Verify the amount under Your balances after confirmation.</p>}
        </MotionSwap>
        {children}
      </div>
    </section>
  );
}
