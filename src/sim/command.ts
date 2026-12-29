import { SIZE } from '../data/balance';
import { isRelic } from '../data/relics';
import { SLATES } from '../data/slates';
import { GEM_TYPES, RECIPES } from '../data/towers';
import type { Command } from './game';

type Check = (v: unknown) => boolean;
const whole = (min: number, max: number): Check => (v) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const id = whole(1, 1e9), cell = whole(0, SIZE - 1);
const isSlate: Check = (v) => typeof v === 'string' && Object.hasOwn(SLATES, v);

/** Attacks come from the relay in a race only: as a move of a player they would be free gold. */
type Playable = Exclude<Command['type'], 'raid' | 'raided'>;
const SHAPES: { [K in Playable]: Record<Exclude<keyof Extract<Command, { type: K }>, 'type'>, Check> } = {
  place: { x: cell, y: cell }, removeStone: { x: cell, y: cell },
  keep: { id }, downgrade: { id }, merge: { id, count: (v) => v === 2 || v === 4 }, combine: { id, recipe: whole(0, RECIPES.length - 1) },
  swap: { id, other: whole(-1, 1e9) }, slate: { slate: isSlate, x: cell, y: cell }, moveSlate: { id, x: cell, y: cell },
  wish: { target: (v) => isSlate(v) || (GEM_TYPES as readonly unknown[]).includes(v) },
  give: { seat: whole(0, 3), gold: whole(1, 1e6) },
  relic: { relic: isRelic },
  undo: {}, upgradeOdds: {}, repair: {}, endless: {}, startWave: {},
};

/** Reads a move that came from another player's computer. Null for anything but a proper command, with nothing extra on it. */
export function readCommand(move: Record<string, unknown>): Command | null {
  const { type } = move;
  if (typeof type !== 'string' || !Object.hasOwn(SHAPES, type)) return null;
  const shape = Object.entries(SHAPES[type as Playable]) as [string, Check][];
  if (!shape.every(([key, ok]) => ok(move[key]))) return null;
  return Object.fromEntries([['type', type], ...shape.map(([key]) => [key, move[key]])]) as unknown as Command;
}
