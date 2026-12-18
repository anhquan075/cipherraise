import { Lock, LockOpen } from "lucide-react";
import { FlowPacket } from "./FlowPacket";
import { NodeBody, type HubLists } from "./FlowNodeBody";
import { FLOW_NODES, WIDE_LAYOUT, nodeExists, sizeOf, type FlowLayout, type NodeKey, type Point } from "../lib/sandbox-flow-nodes";
import { flowRoutes, routeKey } from "../lib/sandbox-flow-routes";
import { FLOW_STEPS, LAUNCHER_STATES, holdsAt, launcherAt, type FlowCall } from "../lib/sandbox-contract-flow";
import { chipValue, reading, type Chip, type View } from "../lib/sandbox-money";
import { useMediaQuery } from "../lib/use-media-query";

interface Props {
  stepIdx: number;
  callIdx: number;
  view: View;
  selected: NodeKey | null;
  onSelectNode: (key: NodeKey | null) => void;
  onSelectCall: (idx: number) => void;
}

interface Edge {
  d: string;
  mid: Point;
  call: FlowCall;
}

/** The routed right-angle connector for each call; a call and its reply take separate lanes. */
function buildEdges(calls: FlowCall[], layout: FlowLayout): Edge[] {
  const routes = flowRoutes();
  return calls.map((call) => {
    const route = routes.get(routeKey(call.from, call.to));
    if (route) return { d: route.d, mid: route.mid, call };
    // A connector that could not be routed falls back to a straight line, so the call still shows.
    const a = layout.pos[call.from];
    const b = layout.pos[call.to];
    return { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, call };
  });
}

const PACKET_H = 24;
const CHAR_W = 6.8;

/** The text on a travelling packet, and how wide its box needs to be. */
function packetFace(chip: Chip, view: View) {
  const { text, hidden } = chipValue(chip, view);
  const value = hidden ? "••••" : text;
  // A long value drops its label, so the packet stays narrower than the short connectors it rides.
  const label = chip.call ? chip.label : chip.label.length + value.length > 14 ? value : `${chip.label} ${value}`;
  const icon = chip.call ? false : hidden || reading(chip, view) === "yours";
  const w = Math.round(label.length * CHAR_W + 18 + (icon ? 16 : 0));
  return { label, hidden, icon, w, kind: reading(chip, view) };
}

export function FlowDiagram({ stepIdx, callIdx, view, selected, onSelectNode, onSelectCall }: Props) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const layout = WIDE_LAYOUT;
  const calls = FLOW_STEPS[stepIdx].calls;
  const edges = buildEdges(calls, layout);
  const current = calls[callIdx];
  const involved = new Set<NodeKey>(calls.flatMap((c) => [c.from, c.to]));
  const active = new Set<NodeKey>([current.from, current.to]);

  const holds = holdsAt(stepIdx, callIdx);
  const snap = launcherAt(stepIdx, callIdx);
  const stateNow = LAUNCHER_STATES.findIndex((st) => st.key === snap.state);
  const hubLists: HubLists = {
    states: LAUNCHER_STATES.map((st, i) => ({
      key: st.key,
      status: i < stateNow ? ("done" as const) : i === stateNow ? ("current" as const) : ("todo" as const),
    })),
    stored: snap.writes.map((key) => ({ key, fresh: snap.fresh.includes(key) })),
  };
  const before =
    callIdx > 0 ? holdsAt(stepIdx, callIdx - 1) : stepIdx > 0 ? holdsAt(stepIdx - 1, FLOW_STEPS[stepIdx - 1].calls.length - 1) : {};

  return (
    <div className="flow-frame" style={{ "--board-w": layout.width } as React.CSSProperties}>
    <div className="flow-board" style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
      <svg className="flow-svg" viewBox={`0 0 ${layout.width} ${layout.height}`} aria-hidden="true">
        <defs>
          {(["past", "current", "future"] as const).map((k) => (
            <marker key={k} id={`flow-arrow-${k}`} viewBox="0 0 10 8" refX="9" refY="4" markerWidth="10" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M 0 0 L 10 4 L 0 8 z" className={`flow-arrow flow-arrow--${k}`} />
            </marker>
          ))}
        </defs>

        <g className="flow-edges">
          {edges.map((edge, i) => {
            const status = i < callIdx ? "past" : i === callIdx ? "current" : "future";
            return (
              <path
                key={i}
                d={edge.d}
                className="flow-edge"
                data-status={status}
                data-off-chain={edge.call.offChain ? "true" : undefined}
                data-lit={selected && (edge.call.from === selected || edge.call.to === selected) ? "true" : undefined}
                pathLength={status === "current" && !edge.call.offChain ? 1 : undefined}
                markerEnd={`url(#flow-arrow-${status})`}
                fill="none"
              />
            );
          })}
        </g>

        {edges.map((edge, i) => {
          const status = i < callIdx ? "past" : i === callIdx ? "current" : "future";
          return (
            <g key={`badge-${i}`} className="flow-badge" data-status={status} transform={`translate(${edge.mid.x} ${edge.mid.y})`} onClick={() => onSelectCall(i)}>
              <circle r={11} />
              <text textAnchor="middle" dominantBaseline="central">
                {i + 1}
              </text>
            </g>
          );
        })}

        {current.packets.map((chip, i) => {
          const face = packetFace(chip, view);
          const edge = edges[callIdx];
          const body = (
            <g className="flow-packet" data-reading={face.kind}>
              <rect x={-face.w / 2} y={-PACKET_H / 2} width={face.w} height={PACKET_H} rx={4} />
              {face.icon && (face.hidden ? <Lock x={-face.w / 2 + 6} y={-6} width={12} height={12} strokeWidth={2} /> : <LockOpen x={-face.w / 2 + 6} y={-6} width={12} height={12} strokeWidth={2} />)}
              <text x={face.icon ? 8 : 0} textAnchor="middle" dominantBaseline="central">
                {face.label}
              </text>
            </g>
          );
          if (reduceMotion) {
            const offset = (i - (current.packets.length - 1) / 2) * (PACKET_H + 6);
            return (
              <g key={`${stepIdx}-${callIdx}-${chip.id}`} transform={`translate(${edge.mid.x} ${edge.mid.y + offset + 26})`}>
                {body}
              </g>
            );
          }
          return (
            <FlowPacket key={`${stepIdx}-${callIdx}-${chip.id}`} path={edge.d} index={i}>
              {body}
            </FlowPacket>
          );
        })}
      </svg>

      {(Object.keys(FLOW_NODES) as NodeKey[]).map((key) => {
        const node = FLOW_NODES[key];
        const p = layout.pos[key];
        const size = sizeOf(layout, key);
        const exists = nodeExists(node, stepIdx, callIdx);
        const chips = exists ? (holds[key] ?? []) : [];
        const prevIds = new Set((before[key] ?? []).map((c) => c.id));
        return (
          <button
            key={key}
            type="button"
            className="flow-node"
            style={{
              left: `${((p.x - size.w / 2) / layout.width) * 100}%`,
              top: `${((p.y - size.h / 2) / layout.height) * 100}%`,
              width: `${(size.w / layout.width) * 100}%`,
              height: `${(size.h / layout.height) * 100}%`,
            }}
            data-active={active.has(key) ? "true" : undefined}
            data-dim={!involved.has(key) && exists ? "true" : undefined}
            data-ghost={exists ? undefined : "true"}
            data-selected={selected === key ? "true" : undefined}
            data-kind={node.kind}
            data-testid={node.kind === "hub" ? "launcher-panel" : undefined}
            data-off-chain={node.offChain ? "true" : undefined}
            aria-pressed={selected === key}
            aria-label={`${node.name}${exists ? "" : ", not created yet"}`}
            onClick={() => onSelectNode(selected === key ? null : key)}
          >
            <NodeBody node={node} exists={exists} chips={chips} prevIds={prevIds} view={view} hub={node.kind === "hub" ? hubLists : undefined} part={key === current.from ? "from" : key === current.to ? "to" : undefined} />
          </button>
        );
      })}
    </div>
    </div>
  );
}
