import { ArrowRight, Check } from "lucide-react";
import { LAUNCHER_STATES, launcherAt } from "../lib/sandbox-contract-flow";
import { StatusCard, StatusSection, type RowState } from "./StatusCard";

/** The launcher as a card for phones, where the diagram shows no launcher box: its states in order, then what it has stored. */
export function LauncherPanel({ stepIdx, callIdx }: { stepIdx: number; callIdx: number }) {
  const snap = launcherAt(stepIdx, callIdx);
  const currentIdx = LAUNCHER_STATES.findIndex((s) => s.key === snap.state);

  return (
    <StatusCard title="The launcher" meta={snap.state} testId="launcher-panel">
      <StatusSection title="State">
        <ol className="status-list" aria-label="Launcher state">
          {LAUNCHER_STATES.map((s, i) => {
            const state: RowState = i < currentIdx ? "done" : i === currentIdx ? "now" : "next";
            return (
              <li key={s.key} className="status-row" data-state={state} aria-current={state === "now" ? "step" : undefined}>
                <span className="status-row__mark num" aria-hidden="true">
                  {state === "done" ? <Check size={14} /> : i + 1}
                </span>
                <span className="status-row__text">
                  {s.key}
                  {s.moveIn && (
                    <span className="status-row__sub num">
                      <ArrowRight size={12} aria-hidden="true" /> {s.moveIn}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </StatusSection>

      <StatusSection title="Stored in this step so far">
        <ul className="status-list" aria-label="Stored so far">
          {snap.writes.length === 0 ? (
            <li className="status-row" data-state="next">
              <span className="status-row__text">Nothing yet</span>
            </li>
          ) : (
            snap.writes.map((w) => (
              <li key={w} className="status-row" data-state="done">
                <span className="status-row__mark" aria-hidden="true">
                  <Check size={14} />
                </span>
                <span className="status-row__text num">{w}</span>
              </li>
            ))
          )}
        </ul>
      </StatusSection>
    </StatusCard>
  );
}
