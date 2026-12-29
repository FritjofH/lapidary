import type { Point } from './data/balance';
import type { SlateKind } from './data/slates';
import type { Game } from './sim/game';
import type { Board } from './sim/board';
import { cellIndex, findRoute } from './sim/grid';
import { boardOf } from './sim/makeBoard';
import { canPlace, isBuilding } from './sim/round';
import { slateSpot } from './sim/slates';
import { STONE, towerById, type GameState, type Slate } from './sim/state';
import type { CursorKind } from './ui/cursors';

/** The cell under the mouse while placing. `route` is the new walk, when building there would change it. */
export interface Hover { x: number; y: number; ok: boolean; route: Point[] | null; slate?: SlateKind; power?: number }

const isSame = (last: Hover, cell: Point) => last.x === cell.x && last.y === cell.y && !last.slate;

export function previewAt(game: Game, cell: Point | null, last: Hover | null): Hover | null {
  const cells = game.state.cells;
  if (!cell || cells[cellIndex(cell.x, cell.y)] !== 0) return null;
  if (last && isSame(last, cell)) return last;
  const ok = canPlace(game.state, cell.x, cell.y) === null;
  return { ...cell, ok, route: ok && touches(game.route, cell) ? routeWith(cells, cell, boardOf(game.state)) : null };
}

/** What the player is about to lay down: a new slate, or one that moves. */
export type Laying = { kind: SlateKind; power: number; moving?: Slate };

export function previewSlate({ state }: Game, cell: Point | null, { kind, power, moving }: Laying): Hover | null {
  return cell && { ...cell, ok: slateSpot(state, cell.x, cell.y, moving) === null, route: null, slate: kind, power };
}

/** What stands on a cell: the id of a slate or tower, `STONE`, or 0. */
export const contentAt = (s: GameState, { x, y }: Point) => s.slates.find((o) => o.x === x && o.y === y)?.id ?? s.cells[cellIndex(x, y)];

const fits = (hover: Hover | null, kind: CursorKind): CursorKind => (hover?.ok ? kind : 'blocked');

function buildingCursor(state: GameState, cell: Point, hover: Hover | null): CursorKind {
  const content = contentAt(state, cell);
  if (content > 0) return 'use';
  if (content === STONE) return isBuilding(state) ? 'stone' : 'plain';
  return state.phase === 'place' ? fits(hover, 'place') : 'plain';
}

/** What the next click on the board is for, instead of the usual. */
export interface Aim { laying: Laying | null; swapping: number | null }

/** Choosing a swap or a slate. Choosing the same one again takes it back. */
export const aimSwap = ({ swapping }: Aim, id: number): Aim => ({ laying: null, swapping: swapping === id ? null : id });
const sameSlate = (a: Laying | null, b: Laying) => a?.kind === b.kind && a.power === b.power && a.moving?.id === b.moving?.id;
export const aimLay = ({ laying }: Aim, next: Laying): Aim => ({ laying: sameSlate(laying, next) ? null : next, swapping: null });

const swapCursor = (s: GameState, cell: Point, id: number): CursorKind => {
  const other = towerById(s, contentAt(s, cell));
  return other && !other.fresh && other.id !== id ? 'swap' : 'blocked';
};

/** The pointer that says what a click on this cell does. */
export function cursorAt({ state }: Game, cell: Point | null, hover: Hover | null, { laying, swapping }: Aim): CursorKind {
  if (!cell) return 'plain';
  if (swapping !== null) return swapCursor(state, cell, swapping);
  return laying ? fits(hover, 'slate') : buildingCursor(state, cell, hover);
}

const touches = (route: readonly Point[], c: Point) => route.some((p) => Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) <= 1);

function routeWith(cells: readonly number[], c: Point, board: Board) {
  const next = cells.slice();
  next[cellIndex(c.x, c.y)] = STONE;
  return findRoute(next, board);
}
