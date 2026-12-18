import { FLOW_STEPS } from "./sandbox-contract-flow";
import { WIDE_LAYOUT, sizeOf, type NodeKey } from "./sandbox-flow-nodes";
import { routeConnectors, type Route, type RouteRect } from "./orthogonal-router";

/** The hub box that connectors enter and leave on its left side only. */
const HUB: NodeKey = "launcher";

let cached: Map<string, Route> | null = null;

/** Every connector the five steps use, routed once over the board, keyed `from>to`. */
export function flowRoutes(): Map<string, Route> {
  if (cached) return cached;
  const rects: Record<string, RouteRect> = {};
  for (const key of Object.keys(WIDE_LAYOUT.pos) as NodeKey[]) {
    const c = WIDE_LAYOUT.pos[key];
    const size = sizeOf(WIDE_LAYOUT, key);
    rects[key] = { x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h };
  }
  const requests = FLOW_STEPS.flatMap((step) => step.calls.map((call) => ({ from: call.from, to: call.to })));
  cached = routeConnectors(rects, requests, { width: WIDE_LAYOUT.width, height: WIDE_LAYOUT.height, leftOnly: [HUB] });
  return cached;
}

export function routeKey(from: NodeKey, to: NodeKey): string {
  return `${from}>${to}`;
}
