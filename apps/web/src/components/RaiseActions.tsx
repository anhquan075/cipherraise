import { AlertTriangle, Play, RotateCcw } from "lucide-react";
import type { PostDeadlineInspection } from "../lib/post-deadline-steps";

interface RaiseActionsProps {
  state: number;
  stepInfo: PostDeadlineInspection | null;
  busy: boolean;
  connected: boolean;
  onRefund: () => void;
  onCloseAndLaunch: () => void;
  onEscapeHatch: (fn: "abortLaunch" | "abortStalledClose") => void;
}

/**
 * The one thing this raise can do next, as buttons above the panels.
 * Renders nothing when no step is open, so the rail never carries an empty box.
 */
export function RaiseActions({ state, stepInfo, busy, connected, onRefund, onCloseAndLaunch, onEscapeHatch }: RaiseActionsProps) {
  const refund = state === 2;
  const step = stepInfo && stepInfo.nextAction !== "done" ? stepInfo : null;
  const waiting = stepInfo?.nextAction === "wait-deadline";
  const abortClose = stepInfo?.canAbortStalledClose === true;
  const abortLaunch = stepInfo?.canAbortLaunch === true;
  if (!refund && !step && !abortClose && !abortLaunch) return null;

  return (
    <div className="raise-actions" data-testid="raise-actions">
      {refund && (
        <button type="button" className="btn btn--primary" disabled={busy || !connected} onClick={onRefund}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>Claim refund</span>
        </button>
      )}
      {waiting && <p className="meta-txt">Closing opens after the deadline.</p>}
      {step && (
        <button type="button" className="btn btn--primary" disabled={busy || !connected || waiting} onClick={onCloseAndLaunch}>
          <Play size={14} aria-hidden="true" />
          <span>{busy ? "Running" : "Close and launch"}</span>
        </button>
      )}
      {abortClose && (
        <button type="button" className="btn btn--secondary" disabled={busy || !connected} onClick={() => onEscapeHatch("abortStalledClose")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort close (7d)</span>
        </button>
      )}
      {abortLaunch && (
        <button type="button" className="btn btn--secondary" disabled={busy || !connected} onClick={() => onEscapeHatch("abortLaunch")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort launch (24h)</span>
        </button>
      )}
    </div>
  );
}
