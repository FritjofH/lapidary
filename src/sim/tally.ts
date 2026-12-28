import { TOWERS } from '../data/towers';
import type { Tower } from './state';

type Counts = Record<string, number>;

/** What a game's statistics need and the board itself forgets. */
export interface Tally {
  /** Special towers made, by kind. */
  made: Counts;
  /** Damage by the kind a tower was at the time, also by towers since used up. */
  damage: Counts;
  /** Creatures that reached the vault, by kind. */
  leaks: Counts;
}

export function count(counts: Counts, kind: string, amount = 1) { counts[kind] = (counts[kind] ?? 0) + amount; }

const isCounts = (v: unknown): v is Counts =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((n) => Number.isFinite(n) && n >= 0);

export function isTally(v: unknown): v is Tally {
  if (typeof v !== 'object' || v === null) return false;
  const { made, damage, leaks } = v as Tally;
  return [made, damage, leaks].every(isCounts);
}

/** The best guess for a game that has no tally: what the towers on the board still tell. */
export function tallyOf(towers: readonly Tower[] = []): Tally {
  const tally: Tally = { made: {}, damage: {}, leaks: {} };
  for (const t of towers) {
    if (t.totalDamage > 0) count(tally.damage, t.kind, t.totalDamage);
    if (!TOWERS[t.kind].gem) count(tally.made, t.kind);
  }
  return tally;
}
