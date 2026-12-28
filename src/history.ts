import { TOWERS } from './data/towers';
import { KIND_INFO, WAVES } from './data/waves';
import type { GameState } from './sim/state';
import { isTally, type Tally } from './sim/tally';

const KEY = 'lapidary.history', MAX_GAMES = 300;

export interface Played { date: string; seed: number; won: boolean; wave: number; castle: number; kills: number; leaks: number; tally: Tally }

const count = (v: unknown) => Number.isFinite(v) && (v as number) >= 0;

function isPlayed(v: unknown): v is Played {
  if (typeof v !== 'object' || v === null) return false;
  const g = v as Played;
  const numbers = [g.wave, g.castle, g.kills, g.leaks].every(count) && Number.isFinite(g.seed);
  return numbers && typeof g.won === 'boolean' && !Number.isNaN(Date.parse(g.date)) && isTally(g.tally);
}

/** Every finished game on this device, oldest first. */
export function history(): Played[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(isPlayed) : [];
  } catch { return []; }
}

const sameGame = (a: Played, b: Played) => a.seed === b.seed && a.wave === b.wave && a.kills === b.kills;

/** Safe to call again for the same finished game: it is counted once. */
export function remember(s: GameState): void {
  const damage = Object.fromEntries(Object.entries(s.tally.damage).map(([kind, n]) => [kind, Math.round(n)]));
  const game: Played = {
    date: new Date().toISOString(), seed: s.seed, won: s.phase === 'won', wave: Math.min(s.wave, WAVES.length),
    castle: s.castle, kills: s.kills, leaks: s.leaks, tally: { ...s.tally, damage },
  };
  const list = history(), last = list.at(-1);
  if (last && sameGame(last, game)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...list, game].slice(-MAX_GAMES)));
  } catch { /* Blocked or full: this game is not counted. */ }
}

export interface Ranked { kind: string; amount: number; share: number }

/** Adds up one kind of count over all games, highest first. `share` is relative to the highest. */
function rank(maps: Record<string, number>[], known: object): Ranked[] {
  const total = new Map<string, number>();
  for (const map of maps) for (const [kind, n] of Object.entries(map)) if (n > 0 && Object.hasOwn(known, kind)) total.set(kind, (total.get(kind) ?? 0) + n);
  const list = [...total].sort((a, b) => b[1] - a[1]);
  return list.map(([kind, amount]) => ({ kind, amount, share: amount / list[0][1] }));
}

export function summarize(games: Played[]) {
  if (games.length === 0) return null;
  const sum = (of: (g: Played) => number) => games.reduce((n, g) => n + of(g), 0);
  return {
    games: games.length, wins: sum((g) => Number(g.won)), averageWave: sum((g) => g.wave) / games.length,
    kills: sum((g) => g.kills), leaks: sum((g) => g.leaks),
    made: rank(games.map((g) => g.tally.made), TOWERS), damage: rank(games.map((g) => g.tally.damage), TOWERS), leaked: rank(games.map((g) => g.tally.leaks), KIND_INFO),
  };
}
