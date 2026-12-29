import { MEDALS, TESTS } from './data/balance';
import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from './data/difficulty';
import { TOWERS } from './data/towers';
import { KIND_INFO, WAVES } from './data/waves';
import { modeOf, type Mode } from './mode';
import type { GameState } from './sim/state';
import { isTally, type Tally } from './sim/tally';

const KEYS: Record<Mode, string> = { classic: 'lapidary.history', expedition: 'lapidary.history.expedition' }, MAX_GAMES = 300;

/** `difficulty` and `tests` are missing on games from before they existed. `endless` is the wave reached after the win. */
export interface Played { date: string; seed: number; won: boolean; wave: number; castle: number; kills: number; leaks: number; tally: Tally; difficulty?: Difficulty; tests?: number[]; testTimes?: (number | null)[]; endless?: number; daily?: string }

const count = (v: unknown) => Number.isFinite(v) && (v as number) >= 0;

/** Missing is fine: such a game counts as Normal, without tests. */
const isLevel = (v: unknown) => v === undefined || Object.hasOwn(DIFFICULTIES, String(v));
const isListOf = (ok: (v: unknown) => boolean) => (v: unknown) => v === undefined || (Array.isArray(v) && v.every(ok));
const isScores = isListOf(count), isTimes = isListOf((v) => v === null || count(v));

function isPlayed(v: unknown): v is Played {
  if (typeof v !== 'object' || v === null) return false;
  const g = v as Played;
  const numbers = [g.wave, g.castle, g.kills, g.leaks].every(count) && Number.isFinite(g.seed);
  return [numbers, typeof g.won === 'boolean', !Number.isNaN(Date.parse(g.date)), isTally(g.tally), isLevel(g.difficulty), isScores(g.tests), isTimes(g.testTimes), g.endless === undefined || count(g.endless), g.daily === undefined || typeof g.daily === 'string'].every(Boolean);
}

/** Every finished game on this device, oldest first. Games on other boards are kept apart, because they cannot be compared. */
export function history(mode: Mode = 'classic'): Played[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEYS[mode]) ?? '[]');
    return Array.isArray(list) ? list.filter(isPlayed) : [];
  } catch { return []; }
}

type Finished = Pick<Played, 'seed' | 'wave' | 'kills'>;
const sameGame = (a: Finished, b: Finished) => a.seed === b.seed && a.wave === b.wave && a.kills === b.kills;

function store(mode: Mode, list: Played[]) {
  try { localStorage.setItem(KEYS[mode], JSON.stringify(list.slice(-MAX_GAMES))); } catch { /* Blocked or full: this game is not counted. */ }
}

/** Safe to call again for the same finished game: it is counted once. An endless game adds to the win it began with. */
export function remember(s: GameState): void {
  const damage = Object.fromEntries(Object.entries(s.tally.damage).map(([kind, n]) => [kind, Math.round(n)]));
  const game: Played = {
    date: new Date().toISOString(), seed: s.seed, won: s.phase === 'won', wave: Math.min(s.wave, WAVES.length),
    castle: s.castle, kills: s.kills, leaks: s.leaks, tally: { ...s.tally, damage }, difficulty: s.difficulty, tests: s.tests, testTimes: s.testTimes,
    ...(s.daily !== null && { daily: s.daily }),
  };
  const mode = modeOf(s), list = history(mode);
  if (s.endless) store(mode, goneOn(list, game, s.wave));
  else if (!list.some((g) => sameGame(g, game))) store(mode, [...list, game]);
}

/** The latest win with a seed. A daily game can be won more than once. */
const lastWin = (list: Played[], seed: number) => list.findLastIndex((g) => g.won && g.seed === seed);

/** The games with the win behind an endless game brought up to date. */
function goneOn(list: Played[], { seed, kills, leaks, tally }: Played, endless: number) {
  const win = lastWin(list, seed);
  return list.map((g, i) => (i === win ? { ...g, kills, leaks, tally, endless } : g));
}

export interface EndlessRun { wave: number; difficulty: Difficulty }

/** The longest endless game, leaving out the latest one with `seed`. */
export function bestEndless(games: Played[], seed?: number): EndlessRun | null {
  const skip = seed === undefined ? -1 : lastWin(games, seed);
  const runs = games.flatMap((g, i) => (g.endless && i !== skip ? [{ wave: g.endless, difficulty: difficultyOf(g) }] : []));
  return runs.reduce<EndlessRun | null>((best, r) => (r.wave > (best?.wave ?? 0) ? r : best), null);
}

export const difficultyOf = (g: { difficulty?: Difficulty }): Difficulty => g.difficulty ?? 'normal';

/** `time` is how many seconds the colossus lasted, if it was killed. */
interface Try { wave: number; score: number; time?: number }
export interface BestTest extends Try { difficulty: Difficulty }

/** Higher is better. Scores from when nothing could kill the colossus count as a gold medal without a time. */
const worth = ({ wave, score, time }: Try) => Math.min(score, MEDALS[TESTS.indexOf(wave)].gold.score) + (time === undefined ? 0 : 1 / (1 + time));

/** The best damage-test score of each test wave, the older game first in a tie. */
export function bestTests(games: Played[]): BestTest[] {
  return TESTS.flatMap((wave, i) => {
    const scores = games.flatMap((g) => (g.tests?.[i] ? [{ wave, score: g.tests[i], time: g.testTimes?.[i] ?? undefined, difficulty: difficultyOf(g) }] : []));
    return scores.length === 0 ? [] : [scores.reduce((best, s) => (worth(s) > worth(best) ? s : best))];
  });
}

export interface TestResult extends Try { best: boolean }

/** This finished game's scores. Call it after `remember`: the game is then the last one stored, and is not compared with itself. */
export function testResults(s: Pick<GameState, 'seed' | 'wave' | 'kills' | 'tests' | 'testTimes' | 'expedition'>): TestResult[] {
  const games = history(modeOf(s)), last = games.at(-1), stored = last !== undefined && sameGame(last, s);
  const before = bestTests(games.slice(0, -1));
  return s.tests.map((score, i) => {
    const now = { wave: TESTS[i], score, time: s.testTimes[i] ?? undefined }, old = before.find((b) => b.wave === now.wave);
    return { ...now, best: stored && worth(now) > (old ? worth(old) : 0) };
  });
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
  const byDifficulty = DIFFICULTY_ORDER.map((difficulty) => {
    const own = games.filter((g) => difficultyOf(g) === difficulty);
    return { difficulty, games: own.length, wins: own.filter((g) => g.won).length };
  }).filter((d) => d.games > 0);
  return {
    byDifficulty, games: games.length, wins: sum((g) => Number(g.won)), averageWave: sum((g) => g.wave) / games.length,
    kills: sum((g) => g.kills), leaks: sum((g) => g.leaks),
    made: rank(games.map((g) => g.tally.made), TOWERS), damage: rank(games.map((g) => g.tally.damage), TOWERS), leaked: rank(games.map((g) => g.tally.leaks), KIND_INFO),
  };
}
