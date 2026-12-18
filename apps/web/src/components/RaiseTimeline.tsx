import { Check } from "lucide-react";
import { RAISE_STATE_LABELS } from "../lib/contracts";

type StopStatus = "done" | "current" | "upcoming";

/** The path a raise takes. A raise that falls short leaves it at the close and ends in a refund. */
export function lifecycleStops(state: number): { label: string; status: StopStatus }[] {
  const path = state === 2 ? ["Open", "Closing", "Refunding"] : ["Open", "Closing", "Unwrapping", "Launched"];
  const at = state === 2 ? 2 : state === 3 ? 2 : state === 4 ? 3 : state;
  return path.map((label, i) => ({ label, status: i < at ? "done" : i === at ? "current" : "upcoming" }));
}

const NEXT_STEP: Record<number, string> = {
  0: "Sealed contributions are open.",
  1: "Closed. Decrypting the total.",
  2: "Under the minimum. Refunds are open.",
  3: "Total revealed. Releasing the quote.",
  4: "Live on Flap.",
};

/**
 * The lifecycle as one horizontal strip: a ticked disc for each stop passed, a gold ring on the stop the raise is
 * at, a dashed ring for what is still ahead. The sentence about what happens next sits under the strip.
 */
export function RaiseTimeline({ state }: { state: number }) {
  const stateLabel = RAISE_STATE_LABELS[state] ?? `State ${state}`;
  return (
    <div className="timeline-wrap">
      <ol className="timeline" aria-label={`Raise lifecycle, now ${stateLabel}`} data-testid="raise-timeline">
        {lifecycleStops(state).map((stop, index) => (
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
      <p className="meta-txt">{NEXT_STEP[state] ?? ""}</p>
    </div>
  );
}
