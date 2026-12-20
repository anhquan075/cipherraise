import { Check } from "lucide-react";
import { RAISE_STATE_LABELS } from "../lib/contracts";

type StopStatus = "done" | "current" | "upcoming";

export function lifecycleStops(state: number, afterUnwrap = false): { label: string; status: StopStatus }[] {
  const path = state === 2
    ? ["Open", "Closing", ...(afterUnwrap ? ["Unwrapping"] : []), "Refunding"]
    : ["Open", "Closing", "Unwrapping", "Launched"];
  const at = path.indexOf(RAISE_STATE_LABELS[state]);
  return path.map((label, i) => ({ label, status: i < at ? "done" : i === at ? "current" : "upcoming" }));
}

/** What the raise is doing at each state, in one sentence. */
export const RAISE_NEXT_STEP: Record<number, string> = {
  0: "Sealed contributions are open.",
  1: "Closed. Decrypting the total.",
  2: "Refunds are open.",
  3: "Total revealed.",
  4: "Token launched.",
};

/**
 * The lifecycle as one horizontal strip: a ticked disc for each stop passed, a gold ring on the stop the raise is
 * at, a dashed ring for what is still ahead.
 */
export function RaiseTimeline({ state, afterUnwrap }: { state: number; afterUnwrap: boolean }) {
  const stateLabel = RAISE_STATE_LABELS[state] ?? `State ${state}`;
  return (
    <div className="timeline-wrap">
      <ol className="timeline" aria-label={`Raise lifecycle, now ${stateLabel}`} data-testid="raise-timeline">
        {lifecycleStops(state, afterUnwrap).map((stop, index) => (
          <li
            key={stop.label}
            className="timeline__item"
            data-status={stop.status}
            aria-current={stop.status === "current" ? "step" : undefined}
          >
            <span className="timeline__mark num" aria-hidden="true">
              {stop.status === "done" ? <Check size={12} /> : index + 1}
            </span>
            <span className="timeline__label">{stop.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
