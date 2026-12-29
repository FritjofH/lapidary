import { cellIndex } from './grid';
import { STONE, type GameState, type Tower } from './state';

/** Turns towers to stone, which keeps the maze as it is. */
export function petrify(s: GameState, gone: readonly Tower[]) {
  for (const t of gone) s.cells[cellIndex(t.x, t.y)] = STONE;
  s.towers = s.towers.filter((t) => !gone.includes(t));
}
