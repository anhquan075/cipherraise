import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { RAISE_NEXT_STEP } from "./RaiseTimeline";
import type { RaiseSnapshot } from "./RaiseStatus";

const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * The first card of the rail: the sentence for what this raise is doing now, and the one step it can take next.
 * `children` carries the actions and the connect prompt.
 */
export function RaiseNextStep({ data, children }: { data: RaiseSnapshot; children?: ReactNode }) {
  const waitingForZama = data.state === 3 && data.launchedToken === ZERO;
  return (
    <section className="raise-card raise-next" aria-labelledby="raise-next-title" data-testid="raise-next-step">
      <h2 id="raise-next-title" className="raise-card__title">
        Next step
      </h2>
      <div className="raise-card__body">
        <p className="raise-next__line">{RAISE_NEXT_STEP[data.state] ?? ""}</p>
        {waitingForZama && (
          <div className="notice-band row-wrap" role="note">
            <AlertTriangle size={16} aria-hidden="true" />
            <p className="meta-txt">Waiting for Zama to release the pooled cUSD. The launch can be aborted after 24 hours.</p>
          </div>
        )}
        {children}
      </div>
    </section>
  );
}
