import { SIZE, WAYPOINTS, type Point } from '../data/balance';
import { hypot } from './exact';

export type BuildError = 'outside' | 'reserved' | 'occupied' | 'blocks';

export const cellIndex = (x: number, y: number) => y * SIZE + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

const RESERVED = new Set<number>();
WAYPOINTS.forEach((w, i) => {
  const r = i === 0 || i === WAYPOINTS.length - 1 ? 1 : 0;
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) RESERVED.add(cellIndex(w.x + dx, w.y + dy));
});
export const isReserved = (x: number, y: number) => RESERVED.has(cellIndex(x, y));

// Straight moves come first, so ties resolve to straight lines.
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const DIAGONAL = Math.SQRT2;

/** Free moves from a cell. A diagonal needs both corner cells free. */
function forEachStep(cells: readonly number[], at: number, visit: (next: number, cost: number) => void) {
  const x = at % SIZE, y = (at - x) / SIZE;
  for (const [dx, dy] of STEPS) {
    const nx = x + dx, ny = y + dy;
    if (!inside(nx, ny) || cells[cellIndex(nx, ny)] !== 0) continue;
    const diagonal = dx !== 0 && dy !== 0;
    if (diagonal && (cells[cellIndex(nx, y)] !== 0 || cells[cellIndex(x, ny)] !== 0)) continue;
    visit(cellIndex(nx, ny), diagonal ? DIAGONAL : 1);
  }
}

class Heap {
  private keys: number[] = [];
  private items: number[] = [];
  get size() { return this.items.length; }
  push(key: number, item: number) {
    let i = this.items.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.keys[i] = this.keys[p]; this.items[i] = this.items[p];
      i = p;
    }
    this.keys[i] = key; this.items[i] = item;
  }
  pop(): number {
    const top = this.items[0], key = this.keys.pop()!, item = this.items.pop()!, n = this.items.length;
    if (n === 0) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= key) break;
      this.keys[i] = this.keys[c]; this.items[i] = this.items[c];
      i = c;
    }
    this.keys[i] = key; this.items[i] = item;
    return top;
  }
}

function octile(a: number, b: number) {
  const dx = Math.abs((a % SIZE) - (b % SIZE)), dy = Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));
  return Math.max(dx, dy) + (DIAGONAL - 1) * Math.min(dx, dy);
}

/** A* between two cells. The result leaves out the start cell. */
function findLeg(cells: readonly number[], from: number, to: number): Point[] | null {
  const cost = new Float64Array(SIZE * SIZE).fill(Infinity);
  const prev = new Int32Array(SIZE * SIZE).fill(-1);
  const done = new Uint8Array(SIZE * SIZE);
  const open = new Heap();
  cost[from] = 0;
  open.push(octile(from, to), from);
  while (open.size > 0 && !done[to]) {
    const at = open.pop();
    if (done[at]) continue;
    done[at] = 1;
    forEachStep(cells, at, (next, step) => {
      const c = cost[at] + step;
      if (c >= cost[next] - 1e-9) return;
      cost[next] = c;
      prev[next] = at;
      open.push(c + octile(next, to), next);
    });
  }
  if (!done[to]) return null;
  const leg: Point[] = [];
  for (let at = to; at !== from; at = prev[at]) leg.push({ x: at % SIZE, y: Math.floor(at / SIZE) });
  return leg.reverse();
}

/** The walk through all waypoints, or null when a leg is cut off. */
export function findRoute(cells: readonly number[]): Point[] | null {
  const route: Point[] = [{ ...WAYPOINTS[0] }];
  for (let i = 1; i < WAYPOINTS.length; i++) {
    const a = WAYPOINTS[i - 1], b = WAYPOINTS[i];
    const leg = findLeg(cells, cellIndex(a.x, a.y), cellIndex(b.x, b.y));
    if (!leg) return null;
    route.push(...leg);
  }
  return route;
}

/** All waypoints are mutually reachable exactly when one flood fill finds them all. */
function allConnected(cells: readonly number[]): boolean {
  const start = cellIndex(WAYPOINTS[0].x, WAYPOINTS[0].y);
  const seen = new Uint8Array(SIZE * SIZE);
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    forEachStep(cells, stack.pop()!, (next) => {
      if (seen[next]) return;
      seen[next] = 1;
      stack.push(next);
    });
  }
  return WAYPOINTS.every((w) => seen[cellIndex(w.x, w.y)]);
}

export function canBuild(cells: readonly number[], x: number, y: number): BuildError | null {
  if (!inside(x, y)) return 'outside';
  if (isReserved(x, y)) return 'reserved';
  if (cells[cellIndex(x, y)] !== 0) return 'occupied';
  const next = cells.slice();
  next[cellIndex(x, y)] = -1;
  return allConnected(next) ? null : 'blocks';
}

export function pathLength(path: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return sum;
}

/** A path that can be sampled by distance walked. */
export class Track {
  readonly length: number;
  private readonly marks: number[] = [0];
  constructor(readonly points: readonly Point[]) {
    for (let i = 1; i < points.length; i++) this.marks.push(this.marks[i - 1] + hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    this.length = this.marks[points.length - 1];
  }
  at(dist: number): Point & { dx: number; dy: number } {
    const d = Math.min(Math.max(dist, 0), this.length);
    let lo = 0, hi = this.marks.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.marks[mid] <= d) lo = mid; else hi = mid;
    }
    const a = this.points[lo], b = this.points[hi], len = this.marks[hi] - this.marks[lo];
    const t = (d - this.marks[lo]) / len;
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx, dy };
  }
}
export const AIR_TRACK = new Track(WAYPOINTS);
