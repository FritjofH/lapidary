import { describe, expect, it } from 'vitest';
import { SIZE, WAYPOINTS } from '../src/data/balance';
import { canBuild, cellIndex, findRoute, pathLength } from '../src/sim/grid';

const empty = () => new Array<number>(SIZE * SIZE).fill(0);

describe('route', () => {
  it('visits every waypoint in order on an empty map', () => {
    const route = findRoute(empty())!;
    let at = -1;
    for (const w of WAYPOINTS) {
      const i = route.findIndex((p, k) => k > at && p.x === w.x && p.y === w.y);
      expect(i).toBeGreaterThan(at);
      at = i;
    }
  });

  it('never steps on a blocked cell or squeezes between two diagonal blocks', () => {
    const cells = empty();
    for (let k = 0; k < SIZE - 1; k++) if (canBuild(cells, k, 11) === null) cells[cellIndex(k, 11)] = -1;
    const route = findRoute(cells)!;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i];
      expect(cells[cellIndex(b.x, b.y)]).toBe(0);
      if (a.x !== b.x && a.y !== b.y) {
        expect(cells[cellIndex(a.x, b.y)]).toBe(0);
        expect(cells[cellIndex(b.x, a.y)]).toBe(0);
      }
    }
  });

  it('gets longer when a wall is in the way', () => {
    const cells = empty();
    const before = pathLength(findRoute(cells)!);
    for (let x = 1; x < 9; x++) cells[cellIndex(x, 11)] = -1;
    expect(pathLength(findRoute(cells)!)).toBeGreaterThan(before);
  });
});

describe('canBuild', () => {
  it('refuses waypoints, occupied cells and cells off the map', () => {
    const cells = empty();
    cells[cellIndex(10, 10)] = -1;
    expect(canBuild(cells, WAYPOINTS[2].x, WAYPOINTS[2].y)).toBe('reserved');
    expect(canBuild(cells, 10, 10)).toBe('occupied');
    expect(canBuild(cells, -1, 3)).toBe('outside');
  });

  it('refuses the cell that would seal a checkpoint', () => {
    const cells = empty();
    const c = WAYPOINTS[1];
    const ring: [number, number][] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) ring.push([c.x + dx, c.y + dy]);
    const last = ring.findIndex(([x, y]) => x === c.x + 1 && y === c.y);
    const [gap] = ring.splice(last, 1);
    for (const [x, y] of ring) {
      expect(canBuild(cells, x, y)).toBeNull();
      cells[cellIndex(x, y)] = -1;
    }
    expect(canBuild(cells, gap[0], gap[1])).toBe('blocks');
  });
});
