import { AlertTriangle, Play, RotateCcw } from "lucide-react";
import type { PostDeadlineInspection } from "../lib/post-deadline-steps";

interface RaiseActionsProps {
  state: number;
  stepInfo: PostDeadlineInspection | null;
  busy: boolean;
  connected: boolean;
  onRefund: () => void;
  refunded: boolean;
  onStep: () => void;
  openFour: boolean;
  onEscapeHatch: (fn: "abortLaunch" | "abortStalledClose") => void;
}

/**
 * The one thing this raise can do next, as buttons above the panels.
 * Renders nothing when no step is open, so the rail never carries an empty box.
 */
export function RaiseActions({ state, stepInfo, busy, connected, onRefund, refunded, onStep, openFour, onEscapeHatch }: RaiseActionsProps) {
  const refund = state === 2;
  const step = stepInfo?.nextAction;
  const label = step === "close" ? "Close raise" : step === "finalize" ? "Finalize total" :
    step === "finalize-unwrap" ? "Complete unwrap" : step === "launch" && !openFour ? "Launch on Flap" : null;
  const waiting = stepInfo?.nextAction === "wait-deadline";
  const abortClose = stepInfo?.canAbortStalledClose === true;
  const abortLaunch = stepInfo?.canAbortLaunch === true;
  if (!refund && !step && !abortClose && !abortLaunch) return null;

  return (
    <div className="raise-actions" data-testid="raise-actions">
      {refund && (
        <button type="button" className="btn btn--primary" disabled={busy || !connected || refunded} onClick={onRefund}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>{refunded ? "Refund claimed" : "Claim refund"}</span>
        </button>
      )}
      {waiting && <p className="meta-txt">Closing opens after the deadline.</p>}
      {label && (
        <button type="button" className="btn btn--primary" disabled={busy || !connected} onClick={onStep}>
          <Play size={14} aria-hidden="true" />
          <span>{label}</span>
        </button>
      )}
      {abortClose && (
        <button type="button" className="btn btn--secondary" disabled={busy || !connected} onClick={() => onEscapeHatch("abortStalledClose")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort close</span>
        </button>
      )}
      {abortLaunch && (
        <button type="button" className="btn btn--secondary" disabled={busy || !connected} onClick={() => onEscapeHatch("abortLaunch")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort launch</span>
        </button>
      )}
    </div>
  );
}
