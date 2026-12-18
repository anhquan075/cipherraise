/**
 * Right-angle connector routing for the contract diagram.
 *
 * Every connector runs along a 10px grid, leaves a box through a port on one side, turns as little as it can, keeps
 * clear of every box, and prefers a lane that no earlier connector used, so connectors do not pile onto one line.
 * Routes are found with a shortest-path search whose cost is length plus a penalty per turn plus a penalty for sharing
 * a lane. Connectors that run into a hub (a tall box with many neighbours) each take their own port on its edge.
 *
 * The idea of measuring real box rectangles and drawing connectors from them follows the Flowchart in easeui (MIT);
 * the rounded right-angle trace look follows the "CPU Architecture" piece on 21st.dev. No code was copied.
 *
 * This file imports nothing, so it can run unchanged under Node for layout experiments.
 */

export interface RoutePoint {
  x: number;
  y: number;
}

/** A box by its top-left corner. All values are multiples of 10 so the box edges sit on the grid. */
export interface RouteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Route {
  /** Corner points of the connector, start to end, with the first and last on the boxes' borders. */
  points: RoutePoint[];
  /** SVG path with rounded corners. */
  d: string;
  /** A point on the longest straight run, for the call number. */
  mid: RoutePoint;
  /** Length in px, and the number of turns. */
  length: number;
  turns: number;
}

export interface RouteRequest {
  from: string;
  to: string;
}

export interface RouteOptions {
  width: number;
  height: number;
  /** Box ids that may only be entered or left on their left side (a hub drawn on the right). */
  leftOnly?: string[];
  /** Radius of the rounded corners. */
  radius?: number;
}

const CELL = 10;
/** Clearance between a connector and any box it does not belong to. */
const CLEAR = 8;
/** Distance from a box border to the first grid point of a connector, so the arrow head has room. */
const STUB = 20;
const TURN_COST = 26;
const SHARED_LANE_COST = 16;
const NEAR_BOX_COST = 4;
const START_PAD = 3;
const END_PAD = 5;

type Side = "left" | "right" | "top" | "bottom";
/** Directions in the order +x, +y, -x, -y. */
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const OUTWARD: Record<Side, number> = { right: 0, bottom: 1, left: 2, top: 3 };
const INWARD: Record<Side, number> = { right: 2, bottom: 3, left: 0, top: 1 };

interface Port {
  side: Side;
  /** The grid point at the end of the stub, in grid coordinates. */
  gx: number;
  gy: number;
  /** The point on the box border the connector attaches to, in px. */
  border: RoutePoint;
}

/** Candidate attachment points on each allowed side of a box, every second grid point and clear of the corners. */
function portsOf(rect: RouteRect, leftOnly: boolean): Port[] {
  const ports: Port[] = [];
  const sides: Side[] = leftOnly ? ["left"] : ["left", "right", "top", "bottom"];
  for (const side of sides) {
    const horizontal = side === "top" || side === "bottom";
    const start = horizontal ? rect.x : rect.y;
    const end = start + (horizontal ? rect.w : rect.h);
    let index = 0;
    for (let t = Math.ceil((start + 20) / CELL) * CELL; t <= end - 20; t += CELL, index++) {
      if (index % 2 !== 0) continue;
      let border: RoutePoint;
      if (side === "left") border = { x: rect.x, y: t };
      else if (side === "right") border = { x: rect.x + rect.w, y: t };
      else if (side === "top") border = { x: t, y: rect.y };
      else border = { x: t, y: rect.y + rect.h };
      const out = OUTWARD[side];
      const stub = { x: border.x + DX[out] * STUB, y: border.y + DY[out] * STUB };
      ports.push({ side, gx: stub.x / CELL, gy: stub.y / CELL, border });
    }
  }
  return ports;
}

/** A minimal binary min-heap of [cost, state] pairs. */
class MinHeap {
  private costs: number[] = [];
  private states: number[] = [];

  get size() {
    return this.costs.length;
  }

  push(cost: number, state: number) {
    let i = this.costs.length;
    this.costs.push(cost);
    this.states.push(state);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent] <= this.costs[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): [number, number] {
    const cost = this.costs[0];
    const state = this.states[0];
    const lastCost = this.costs.pop() as number;
    const lastState = this.states.pop() as number;
    if (this.costs.length > 0) {
      this.costs[0] = lastCost;
      this.states[0] = lastState;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.costs.length && this.costs[l] < this.costs[m]) m = l;
        if (r < this.costs.length && this.costs[r] < this.costs[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return [cost, state];
  }

  private swap(a: number, b: number) {
    [this.costs[a], this.costs[b]] = [this.costs[b], this.costs[a]];
    [this.states[a], this.states[b]] = [this.states[b], this.states[a]];
  }
}

function dropCollinear(points: RoutePoint[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (const p of points) {
    const n = out.length;
    if (n >= 2) {
      const a = out[n - 2];
      const b = out[n - 1];
      if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) out[n - 1] = p;
      else out.push(p);
    } else if (n === 1 && out[0].x === p.x && out[0].y === p.y) {
      continue;
    } else {
      out.push(p);
    }
  }
  return out;
}

/** An SVG path through the corner points, with each corner rounded by up to `radius`. */
function roundedPath(points: RoutePoint[], radius: number): string {
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const corner = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(corner.x - prev.x, corner.y - prev.y);
    const outLen = Math.hypot(next.x - corner.x, next.y - corner.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const a = { x: corner.x - ((corner.x - prev.x) / inLen) * r, y: corner.y - ((corner.y - prev.y) / inLen) * r };
    const b = { x: corner.x + ((next.x - corner.x) / outLen) * r, y: corner.y + ((next.y - corner.y) / outLen) * r };
    d += ` L ${a.x} ${a.y} Q ${corner.x} ${corner.y} ${b.x} ${b.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

function describe(points: RoutePoint[], radius: number): Route {
  let length = 0;
  let longest = 0;
  let mid = points[0];
  for (let i = 1; i < points.length; i++) {
    const len = Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
    length += len;
    if (len > longest) {
      longest = len;
      mid = { x: (points[i].x + points[i - 1].x) / 2, y: (points[i].y + points[i - 1].y) / 2 };
    }
  }
  return { points, d: roundedPath(points, radius), mid, length, turns: Math.max(0, points.length - 2) };
}

/**
 * Routes every request over the given boxes. A request that cannot be routed is left out of the result, so a caller
 * can tell a failed layout from a good one.
 */
export function routeConnectors(
  rects: Record<string, RouteRect>,
  requests: RouteRequest[],
  options: RouteOptions,
): Map<string, Route> {
  const radius = options.radius ?? 8;
  const leftOnly = new Set(options.leftOnly ?? []);
  const cols = Math.floor(options.width / CELL) + 1;
  const rows = Math.floor(options.height / CELL) + 1;

  // Grid points a connector may not use: inside any box, or within the clearance of one.
  const blocked = new Uint8Array(cols * rows);
  const near = new Uint8Array(cols * rows);
  const boxes = Object.values(rects);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * CELL;
      const y = j * CELL;
      let isBlocked = i === 0 || j === 0 || i === cols - 1 || j === rows - 1;
      let isNear = false;
      for (const r of boxes) {
        const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
        const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
        const dist = Math.max(dx, dy);
        if (dist < CLEAR) isBlocked = true;
        else if (dist < CLEAR + 10) isNear = true;
      }
      if (isBlocked) blocked[j * cols + i] = 1;
      else if (isNear) near[j * cols + i] = 1;
    }
  }

  const used = new Uint8Array(cols * rows);
  const result = new Map<string, Route>();

  // Short connectors first: they take the direct lanes, and the longer ones go around them.
  const order = [...requests].sort((a, b) => manhattan(rects, a) - manhattan(rects, b));

  for (const request of order) {
    const key = `${request.from}>${request.to}`;
    if (result.has(key)) continue;
    const fromRect = rects[request.from];
    const toRect = rects[request.to];
    if (!fromRect || !toRect) continue;

    const starts = portsOf(fromRect, leftOnly.has(request.from));
    const goals = portsOf(toRect, leftOnly.has(request.to));
    const goalAt = new Map<number, Port>();
    for (const g of goals) goalAt.set((g.gy * cols + g.gx) * 4 + INWARD[g.side], g);

    const stateCount = cols * rows * 4;
    const best = new Float64Array(stateCount).fill(Infinity);
    const from = new Int32Array(stateCount).fill(-1);
    const startPort = new Map<number, Port>();
    const heap = new MinHeap();

    for (const s of starts) {
      if (s.gx < 0 || s.gy < 0 || s.gx >= cols || s.gy >= rows || blocked[s.gy * cols + s.gx]) continue;
      const state = (s.gy * cols + s.gx) * 4 + OUTWARD[s.side];
      const cost = used[s.gy * cols + s.gx] ? SHARED_LANE_COST * 2 : 0;
      if (cost < best[state]) {
        best[state] = cost;
        startPort.set(state, s);
        heap.push(cost, state);
      }
    }

    let found = -1;
    while (heap.size > 0) {
      const [cost, state] = heap.pop();
      if (cost > best[state]) continue;
      if (goalAt.has(state)) {
        found = state;
        break;
      }
      const dir = state & 3;
      const cell = state >> 2;
      const gx = cell % cols;
      const gy = (cell - gx) / cols;

      // Straight ahead.
      const nx = gx + DX[dir];
      const ny = gy + DY[dir];
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) {
        const nc = ny * cols + nx;
        if (!blocked[nc]) {
          const next = nc * 4 + dir;
          const total = cost + CELL + (used[nc] ? SHARED_LANE_COST : 0) + (near[nc] ? NEAR_BOX_COST : 0);
          if (total < best[next]) {
            best[next] = total;
            from[next] = state;
            heap.push(total, next);
          }
        }
      }
      // A quarter turn either way.
      for (const turn of [1, 3]) {
        const nd = (dir + turn) & 3;
        const next = cell * 4 + nd;
        const total = cost + TURN_COST;
        if (total < best[next]) {
          best[next] = total;
          from[next] = state;
          heap.push(total, next);
        }
      }
    }

    if (found < 0) continue;

    // Walk back to the start state, collecting grid points.
    const grid: RoutePoint[] = [];
    let state = found;
    for (;;) {
      const cell = state >> 2;
      const gx = cell % cols;
      const gy = (cell - gx) / cols;
      grid.push({ x: gx * CELL, y: gy * CELL });
      if (from[state] < 0) break;
      state = from[state];
    }
    grid.reverse();

    const start = startPort.get(state) as Port;
    const end = goalAt.get(found) as Port;
    for (const p of grid) used[(p.y / CELL) * cols + p.x / CELL] = 1;

    // The first and last points sit just off the box borders, so the connector and its arrow head touch the boxes.
    const first = { x: start.border.x + DX[OUTWARD[start.side]] * START_PAD, y: start.border.y + DY[OUTWARD[start.side]] * START_PAD };
    const last = { x: end.border.x + DX[OUTWARD[end.side]] * END_PAD, y: end.border.y + DY[OUTWARD[end.side]] * END_PAD };
    const points = dropCollinear([first, ...grid, last]);
    result.set(key, describe(points, radius));
  }

  return result;
}

function manhattan(rects: Record<string, RouteRect>, r: RouteRequest): number {
  const a = rects[r.from];
  const b = rects[r.to];
  if (!a || !b) return Infinity;
  return Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) + Math.abs(a.y + a.h / 2 - (b.y + b.h / 2));
}

/** How many times two different connectors cross each other, for comparing layouts. */
export function countCrossings(routes: Map<string, Route>): number {
  const list = [...routes.values()];
  let crossings = 0;
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      crossings += crossingsBetween(list[a].points, list[b].points);
    }
  }
  return crossings;
}

function crossingsBetween(p: RoutePoint[], q: RoutePoint[]): number {
  let n = 0;
  for (let i = 1; i < p.length; i++) {
    for (let j = 1; j < q.length; j++) {
      if (segmentsCross(p[i - 1], p[i], q[j - 1], q[j])) n++;
    }
  }
  return n;
}

/** True when one segment is horizontal, the other vertical, and they cross in the open interior of both. */
function segmentsCross(a: RoutePoint, b: RoutePoint, c: RoutePoint, d: RoutePoint): boolean {
  const aH = a.y === b.y;
  const cH = c.y === d.y;
  if (aH === cH) return false;
  const [h1, h2, v1, v2] = aH ? [a, b, c, d] : [c, d, a, b];
  const x = v1.x;
  const y = h1.y;
  return x > Math.min(h1.x, h2.x) && x < Math.max(h1.x, h2.x) && y > Math.min(v1.y, v2.y) && y < Math.max(v1.y, v2.y);
}
