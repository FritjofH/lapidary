import { swapCost } from '../data/balance';
import { cellIndex } from './grid';
import { perksOf } from './relics';
import { isBuilding, type Outcome } from './round';
import type { GameState, Tower } from './state';

const kept = (s: GameState, id: number) => s.towers.find((t) => t.id === id && !t.fresh);

function trade(s: GameState, a: Tower, b: Tower) {
  [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
  for (const t of [a, b]) s.cells[cellIndex(t.x, t.y)] = t.id;
}

/** Two towers trade places. The maze stays as it is. */
export function swap(s: GameState, id: number, other: number): Outcome {
  if (!isBuilding(s)) return 'You can swap towers between waves.';
  if (!perksOf(s).swap) return 'A relic keeps your towers where they are.';
  const a = kept(s, id), b = kept(s, other), cost = swapCost(s.swaps);
  if (!a || !b || a === b) return 'Pick another tower that you have kept.';
  if (s.gold < cost) return `That costs ${cost} gold.`;
  s.gold -= cost;
  s.swaps++;
  trade(s, a, b);
  return null;
}
