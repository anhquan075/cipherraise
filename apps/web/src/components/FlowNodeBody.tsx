import { Check, Lock, LockOpen } from "lucide-react";
import type { FlowNode } from "../lib/sandbox-flow-nodes";
import { chipValue, reading, type Chip, type View } from "../lib/sandbox-money";

/** A chip as it sits inside a contract box, or rides along an arrow. */
export function HeldChip({ chip, view, fresh = false }: { chip: Chip; view: View; fresh?: boolean }) {
  const { text, hidden } = chipValue(chip, view);
  const kind = reading(chip, view);
  return (
    <span className="flow-chip" data-reading={kind} data-fresh={fresh ? "true" : undefined}>
      <span className="flow-chip__label">{chip.label}</span>
      {!chip.call && (
        <span className="flow-chip__val num">
          {kind === "hidden" && <Lock size={12} aria-hidden="true" />}
          {kind === "yours" && <LockOpen size={12} aria-hidden="true" />}
          {hidden ? (
            <>
              <span aria-hidden="true">{text}</span>
              <span className="visually-hidden">hidden</span>
            </>
          ) : (
            text
          )}
        </span>
      )}
    </span>
  );
}

export interface StateRow {
  key: string;
  status: "done" | "current" | "todo";
}

/** The launcher's own lists: where it is in its life, and what it has stored in this step. */
export interface HubLists {
  states: StateRow[];
  stored: { key: string; fresh: boolean }[];
}

/** What goes inside a box: its icon and name, then what it holds, or a short role while it holds nothing. */
export function NodeBody({
  node,
  exists,
  chips,
  prevIds,
  view,
  hub,
  part,
}: {
  node: FlowNode;
  exists: boolean;
  chips: Chip[];
  prevIds: Set<string>;
  view: View;
  hub?: HubLists;
  /** Which end of the current call this box is, so the eye finds the sender and the receiver. */
  part?: "from" | "to";
}) {
  const head = (
    <span className="flow-node__head">
      <span className="flow-node__disc">
        <node.icon className="flow-node__icon" size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="flow-node__name">{node.name}</span>
      {part && <span className="flow-node__tag">{part === "from" ? "sends" : "receives"}</span>}
    </span>
  );

  const holds =
    chips.length > 0 ? (
      <span className="flow-node__holds">
        {chips.map((chip) => (
          <HeldChip key={chip.id} chip={chip} view={view} fresh={!prevIds.has(chip.id)} />
        ))}
      </span>
    ) : null;

  if (hub) {
    return (
      <>
        {head}
        <span className="flow-node__section">
          <span className="flow-node__section-title">State</span>
          <span className="flow-node__list">
            {hub.states.map((st) => (
              <span key={st.key} className="flow-node__row" data-status={st.status}>
                {st.status === "done" ? <Check size={14} aria-hidden="true" /> : <span className="flow-node__dot" aria-hidden="true" />}
                <span>{st.key}</span>
                {st.status === "current" && <span className="visually-hidden">, now</span>}
              </span>
            ))}
          </span>
        </span>
        <span className="flow-node__section">
          <span className="flow-node__section-title">Holds</span>
          {holds ?? <span className="flow-node__ghost">Nothing yet</span>}
        </span>
        <span className="flow-node__section" data-testid="launcher-writes">
          <span className="flow-node__section-title">Stored in this step</span>
          {hub.stored.length === 0 ? (
            <span className="flow-node__ghost">Nothing yet</span>
          ) : (
            <span className="flow-node__list">
              {hub.stored.map((w) => (
                <span key={w.key} className="flow-node__row num" data-fresh={w.fresh ? "true" : undefined}>
                  <Check size={14} aria-hidden="true" />
                  <span>{w.key}</span>
                </span>
              ))}
            </span>
          )}
        </span>
      </>
    );
  }

  return (
    <>
      {head}
      {!exists ? (
        <span className="flow-node__ghost">Not created yet</span>
      ) : (
        (holds ?? <span className="flow-node__ghost">{node.role}</span>)
      )}
    </>
  );
}
