import { SIZE, type Point } from '../data/balance';
import { cellIndex, CLASSIC, inside, type Board } from './board';

export { cellIndex, inside };
export { pathLength, Track } from './track';
export type BuildError = 'outside' | 'reserved' | 'occupied' | 'blocks';

export const isReserved = (x: number, y: number, board: Board = CLASSIC) => board.reserved.has(cellIndex(x, y));

// Straight moves come first, so ties resolve to straight lines.
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const DIAGONAL = Math.SQRT2;

/** A move to a cell. A diagonal needs both cells beside it free; a straight move names its own goal there. */
interface Step { next: number; beside: number; across: number; cost: number }

function stepsFrom(at: number): Step[] {
  const x = at % SIZE, y = (at - x) / SIZE;
  return STEPS.filter(([dx, dy]) => inside(x + dx, y + dy)).map(([dx, dy]) => {
    const next = cellIndex(x + dx, y + dy), diagonal = dx !== 0 && dy !== 0;
    return { next, beside: diagonal ? cellIndex(x + dx, y) : next, across: diagonal ? cellIndex(x, y + dy) : next, cost: diagonal ? DIAGONAL : 1 };
  });
}
/** Worked out once: the search for a path asks for them thousands of times. */
const ALL_STEPS = Array.from({ length: SIZE * SIZE }, (_, at) => stepsFrom(at));

/** Free moves from a cell. */
function forEachStep(cells: readonly number[], at: number, visit: (next: number, cost: number) => void) {
  for (const { next, beside, across, cost } of ALL_STEPS[at]) if (cells[next] === 0 && cells[beside] === 0 && cells[across] === 0) visit(next, cost);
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
export function findRoute(cells: readonly number[], { waypoints }: Board = CLASSIC): Point[] | null {
  const route: Point[] = [{ ...waypoints[0] }];
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1], b = waypoints[i];
    const leg = findLeg(cells, cellIndex(a.x, a.y), cellIndex(b.x, b.y));
    if (!leg) return null;
    route.push(...leg);
  }
  return route;
}

/** All waypoints are mutually reachable exactly when one flood fill finds them all. */
export function allConnected(cells: readonly number[], { waypoints }: Board): boolean {
  const start = cellIndex(waypoints[0].x, waypoints[0].y);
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
  return waypoints.every((w) => seen[cellIndex(w.x, w.y)]);
}

export function canBuild(cells: readonly number[], x: number, y: number, board: Board = CLASSIC): BuildError | null {
  if (!inside(x, y)) return 'outside';
  if (isReserved(x, y, board)) return 'reserved';
  if (cells[cellIndex(x, y)] !== 0) return 'occupied';
  const next = cells.slice();
  next[cellIndex(x, y)] = -1;
  return allConnected(next, board) ? null : 'blocks';
}
