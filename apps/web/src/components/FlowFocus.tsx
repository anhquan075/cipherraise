import { ArrowDown } from "lucide-react";
import { FLOW_NODES, nodeExists, type NodeKey } from "../lib/sandbox-flow-nodes";
import { FLOW_STEPS, holdsAt } from "../lib/sandbox-contract-flow";
import type { View } from "../lib/sandbox-money";
import { HeldChip, NodeBody } from "./FlowNodeBody";

interface Props {
  stepIdx: number;
  callIdx: number;
  view: View;
  selected: NodeKey | null;
  onSelectNode: (key: NodeKey | null) => void;
}

/**
 * The phone version of the diagram: the current call as two cards joined by an arrow that carries the amounts,
 * then whatever the other contracts hold. A map of ten boxes does not fit in a phone's width.
 */
export function FlowFocus({ stepIdx, callIdx, view, selected, onSelectNode }: Props) {
  const call = FLOW_STEPS[stepIdx].calls[callIdx];
  const holds = holdsAt(stepIdx, callIdx);
  const before =
    callIdx > 0 ? holdsAt(stepIdx, callIdx - 1) : stepIdx > 0 ? holdsAt(stepIdx - 1, FLOW_STEPS[stepIdx - 1].calls.length - 1) : {};

  const card = (key: NodeKey, active: boolean) => {
    const node = FLOW_NODES[key];
    const exists = nodeExists(node, stepIdx, callIdx);
    const prevIds = new Set((before[key] ?? []).map((c) => c.id));
    return (
      <button
        key={key}
        type="button"
        className="flow-node flow-node--card"
        data-active={active ? "true" : undefined}
        data-ghost={exists ? undefined : "true"}
        data-selected={selected === key ? "true" : undefined}
        data-off-chain={node.offChain ? "true" : undefined}
        aria-pressed={selected === key}
        aria-label={`${node.name}${exists ? "" : ", not created yet"}`}
        onClick={() => onSelectNode(selected === key ? null : key)}
      >
        <NodeBody node={node} exists={exists} chips={exists ? (holds[key] ?? []) : []} prevIds={prevIds} view={view} />
      </button>
    );
  };

  const others = (Object.keys(FLOW_NODES) as NodeKey[]).filter(
    (k) => k !== call.from && k !== call.to && nodeExists(FLOW_NODES[k], stepIdx, callIdx) && (holds[k]?.length ?? 0) > 0,
  );

  return (
    <div className="flow-focus">
      {card(call.from, true)}
      <div className="flow-focus__link" data-off-chain={call.offChain ? "true" : undefined}>
        <ArrowDown size={20} aria-hidden="true" />
        <span className="flow-focus__packets">
          {call.packets.map((chip) => (
            <HeldChip key={chip.id} chip={chip} view={view} fresh />
          ))}
        </span>
        <ArrowDown size={20} aria-hidden="true" />
      </div>
      {card(call.to, true)}
      {others.length > 0 && (
        <div className="flow-focus__others">
          {others.map((k) => card(k, false))}
        </div>
      )}
    </div>
  );
}
