import { SIZE, WAYPOINTS, type Point } from '../data/balance';
import { Track } from './track';

export const cellIndex = (x: number, y: number) => y * SIZE + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

/** What nobody can build or walk on, as it stands in the cells of a game. Wasps fly over it. */
export const ROCK = -2, POND = -3;

export interface Board {
  /** Entrance, five checkpoints, vault. */
  waypoints: readonly Point[];
  /** Cells that have to stay free. */
  reserved: ReadonlySet<number>;
  /** `ROCK` or `POND` for each cell that is blocked from the start. */
  blocked: ReadonlyMap<number, number>;
  /** The way of whoever flies. */
  air: Track;
}

function keptFree(waypoints: readonly Point[]) {
  const cells = new Set<number>();
  waypoints.forEach((w, i) => {
    const r = i === 0 || i === waypoints.length - 1 ? 1 : 0;
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) cells.add(cellIndex(w.x + dx, w.y + dy));
  });
  return cells;
}

export const boardWith = (waypoints: readonly Point[], blocked: ReadonlyMap<number, number> = new Map()): Board =>
  ({ waypoints, blocked, reserved: keptFree(waypoints), air: new Track(waypoints) });

export const emptyCells = ({ blocked }: Board) => Array.from({ length: SIZE * SIZE }, (_, i) => blocked.get(i) ?? 0);

/** The board of every game but an expedition. */
export const CLASSIC = boardWith(WAYPOINTS);
