import { HintButton, walletHint } from "./HintButton";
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
  priced: boolean;
  onEscapeHatch: (fn: "abortLaunch" | "abortStalledClose") => void;
}

/**
 * The one thing this raise can do next, as buttons above the panels.
 * Renders nothing when no step is open, so the rail never carries an empty box.
 */
export function RaiseActions({ state, stepInfo, busy, connected, onRefund, refunded, onStep, openFour, priced, onEscapeHatch }: RaiseActionsProps) {
  const refund = state === 2;
  const reason = walletHint(busy, connected);
  const step = stepInfo?.nextAction;
  const label = step === "close" ? "Close raise" : step === "confirm-crowd" ? "Confirm crowd" : step === "finalize" ? priced ? "Open the final price" : "Finalize total" :
    step === "finalize-unwrap" ? "Complete unwrap" : step === "launch" && !openFour ? "Launch on Flap" : null;
  const waiting = stepInfo?.nextAction === "wait-deadline";
  const abortClose = stepInfo?.canAbortStalledClose === true;
  const abortLaunch = stepInfo?.canAbortLaunch === true;
  if (!refund && !step && !abortClose && !abortLaunch) return null;

  return (
    <div className="raise-actions" data-testid="raise-actions">
      {refund && (
        <HintButton type="button" className="btn btn--primary" reason={refunded ? "This wallet already claimed its refund." : reason} onClick={onRefund}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>{refunded ? "Refund claimed" : "Claim refund"}</span>
        </HintButton>
      )}
      {waiting && <p className="meta-txt">Closing opens after the deadline.</p>}
      {label && (
        <HintButton type="button" className="btn btn--primary" reason={reason} onClick={onStep}>
          <Play size={14} aria-hidden="true" />
          <span>{label}</span>
        </HintButton>
      )}
      {abortClose && (
        <HintButton type="button" className="btn btn--secondary" reason={reason} onClick={() => onEscapeHatch("abortStalledClose")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort close</span>
        </HintButton>
      )}
      {abortLaunch && (
        <HintButton type="button" className="btn btn--secondary" reason={reason} onClick={() => onEscapeHatch("abortLaunch")}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Abort launch</span>
        </HintButton>
      )}
    </div>
  );
}
