import type { Point } from './data/balance';
import type { Game } from './sim/game';
import { canBuild, cellIndex, findRoute } from './sim/grid';
import { STONE } from './sim/state';

/** The cell under the mouse while placing. `route` is the new walk, when building there would change it. */
export interface Hover { x: number; y: number; ok: boolean; route: Point[] | null }

export function previewAt(game: Game, cell: Point | null, last: Hover | null): Hover | null {
  const cells = game.state.cells;
  if (!cell || cells[cellIndex(cell.x, cell.y)] !== 0) return null;
  if (last?.x === cell.x && last.y === cell.y) return last;
  const ok = canBuild(cells, cell.x, cell.y) === null;
  return { ...cell, ok, route: ok && touches(game.route, cell) ? routeWith(cells, cell) : null };
}

const touches = (route: readonly Point[], c: Point) => route.some((p) => Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) <= 1);

function routeWith(cells: readonly number[], c: Point) {
  const next = cells.slice();
  next[cellIndex(c.x, c.y)] = STONE;
  return findRoute(next);
}
