import type { RaiseSnapshot } from "../components/RaiseStatus.tsx";
import { DEPLOYMENTS } from "./contracts.ts";
import type { PostDeadlineInspection } from "./post-deadline-steps.ts";

const LATE_SECONDS = 15 * 60;

/** What a raise page says about our hosted keeper once the sale is over. It watches the newest Flap factories only (docs/keeper.md). */
export function keeperNote(
  raise: Pick<RaiseSnapshot, "launcherKind" | "launcherVersion" | "priced" | "saleDeadline">,
  step: PostDeadlineInspection["nextAction"] | undefined, now = Math.floor(Date.now() / 1000),
): string | undefined {
  const watched = raise.launcherKind === "flap" && (raise.priced || raise.launcherVersion === DEPLOYMENTS.cipherraise.version);
  if (!watched || (step !== "close" && step !== "finalize" && step !== "finalize-unwrap" && step !== "launch")) return;
  return now - Number(raise.saleDeadline) > LATE_SECONDS
    ? "Our keeper has not done this yet. Anyone can press the button."
    : "Our keeper does this, usually within two minutes. You can also press the button.";
}
