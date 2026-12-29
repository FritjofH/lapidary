import { isTape, type Tape } from './net/scores';
import { CASTLE_HP, MAX_MVP, MAX_WISH, ODDS, SIZE } from './data/balance';
import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from './data/difficulty';
import { isRelic } from './data/relics';
import { SLATES } from './data/slates';
import { modeOf, type Mode } from './mode';
import { GEM_TYPES, TOWERS } from './data/towers';
import { WAVES } from './data/waves';
import { brokenRules } from './sim/check';
import { Game } from './sim/game';
import { POND } from './sim/board';
import { isBuilding } from './sim/round';
import { newState, type GameState } from './sim/state';
import { isTally, tallyOf } from './sim/tally';

const SAVE_KEY = 'lapidary.save';
const RESULTS_KEYS: Record<Mode, string> = { classic: 'lapidary.results', expedition: 'lapidary.results.expedition' };
const MAX_RESULTS = 10;

/** `difficulty` is missing on results from before there was a choice. */
/** `endless` is the wave reached after the win. */
export interface Result { endless?: number; difficulty?: Difficulty; wave: number; won: boolean; castle: number; kills: number; date: string; seed: number }

type Fields = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const finite: Check = (v) => Number.isFinite(v);
const positive: Check = (v) => finite(v) && (v as number) >= 0;
const whole = (min: number, max = Number.MAX_SAFE_INTEGER): Check => (v) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const bool: Check = (v) => typeof v === 'boolean';
const matches = (v: unknown, shape: Record<string, Check>) =>
  typeof v === 'object' && v !== null && Object.entries(shape).every(([key, ok]) => ok((v as Fields)[key]));

const TOWER_SHAPE: Record<string, Check> = {
  id: whole(1), x: whole(0, SIZE - 1), y: whole(0, SIZE - 1),
  // hasOwn, because TOWERS['constructor'] also exists.
  kind: (v) => typeof v === 'string' && Object.hasOwn(TOWERS, v),
  fresh: bool, mvp: whole(0, MAX_MVP), kills: whole(0), waveDamage: positive, totalDamage: positive, cooldown: positive,
};

const SLATE_SHAPE: Record<string, Check> = { ...TOWER_SHAPE, kind: (v) => typeof v === 'string' && Object.hasOwn(SLATES, v), power: whole(2, 15) };
const WISH_SHAPE: Record<string, Check> = {
  target: (v) => typeof v === 'string' && ((GEM_TYPES as readonly string[]).includes(v) || Object.hasOwn(SLATES, v)), strength: whole(1, MAX_WISH),
};
const isNote = (amount: string): Check => (v) => v === null || matches(v, { kind: TOWER_SHAPE.kind, wave: whole(1), [amount]: positive });
const FEATS_SHAPE: Record<string, Check> = { strike: isNote('amount'), luck: isNote('chance'), clean: whole(0), cleanest: whole(0) };
const listOf = (ok: Check): Check => (v) => Array.isArray(v) && v.every(ok);
const relicList: Check = (v) => listOf(isRelic)(v) && new Set(v as string[]).size === (v as string[]).length;
const EXPEDITION_SHAPE: Record<string, Check> = { board: whole(0, 0xffffffff), relics: relicList, offer: (v) => v === null || relicList(v), known: (v) => v === undefined || v === true };
const isDifficulty: Check = (v) => typeof v === 'string' && Object.hasOwn(DIFFICULTIES, v);

/** Far beyond what any vault can hold in endless mode. */
const MOST_WAVES = 999;

const STATE_SHAPE: Record<string, Check> = {
  version: (v) => v === 1, seed: finite, rng: whole(0, 0xffffffff),
  phase: (v) => v === 'place' || v === 'choose' || v === 'ready',
  wave: whole(1, MOST_WAVES), endless: bool, castle: whole(1, CASTLE_HP), gold: positive, level: whole(1, ODDS.length), nextId: whole(1),
  cells: (v) => Array.isArray(v) && v.length === SIZE * SIZE && v.every(whole(POND)),
  towers: (v) => Array.isArray(v) && v.every((t) => matches(t, TOWER_SHAPE)),
  kills: whole(0), leaks: whole(0),
  difficulty: isDifficulty, tests: listOf(whole(0)), testTimes: listOf((v) => v === null || positive(v)), slates: listOf((v) => matches(v, SLATE_SHAPE)), repairs: whole(0),
  swaps: whole(0), feats: (v) => matches(v, FEATS_SHAPE), daily: (v) => v === null || (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)),
  scraps: listOf((v) => typeof v === 'string' && Object.hasOwn(TOWERS, v) && TOWERS[v].gem !== undefined),
  wish: (v) => v === null || matches(v, WISH_SHAPE),
  expedition: (v) => v === undefined || matches(v, EXPEDITION_SHAPE),
  undone: (v) => v === undefined || matches(v, { wave: whole(1), kind: (k) => k === null || TOWER_SHAPE.kind(k) }),
};

const RESULT_SHAPE: Record<string, Check> = {
  wave: whole(1, WAVES.length), won: bool, castle: whole(0), kills: whole(0), seed: finite,
  difficulty: (v) => v === undefined || isDifficulty(v), endless: (v) => v === undefined || whole(1, MOST_WAVES)(v),
  date: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
};

function isPlayable(v: unknown): v is GameState {
  if (!matches(v, STATE_SHAPE)) return false;
  const s = v as GameState;
  if (s.endless !== s.wave > WAVES.length || s.tests.length !== s.testTimes.length) return false;
  return [...s.towers, ...s.slates].every((t) => t.id < s.nextId) && brokenRules(Game.load(s)).length === 0;
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Blocked or full: the game goes on unsaved. */ }
}

/** Races have a save of their own, so that they leave a solo game alone. */
export type Slot = '' | `race.${string}`;
const slotKey = (slot: Slot) => (slot ? `lapidary.${slot}` : SAVE_KEY);

export function saveGame(state: GameState, slot: Slot = ''): void {
  if (isBuilding(state)) write(slotKey(slot), state);
}

export function clearGame(slot: Slot = ''): void {
  try { [slotKey(slot), tapeKey(slot)].forEach((k) => localStorage.removeItem(k)); } catch { /* Blocked storage holds nothing to clear. */ }
}

/** The moves behind a save, and the fingerprint of the state they lead to. */
export interface StoredTape { print: string; tape: Tape }
const tapeKey = (slot: Slot) => `${slotKey(slot)}.moves`;
export const writeTape = (slot: Slot, stored: StoredTape) => write(tapeKey(slot), stored);
export function readTape(slot: Slot): StoredTape | null {
  try {
    const v = JSON.parse(localStorage.getItem(tapeKey(slot)) ?? 'null') as StoredTape | null;
    return typeof v?.print === 'string' && isTape(v.tape) ? v : null;
  } catch { return null; }
}

/** Games saved by an older version lack what was added since. */
function upgrade(v: unknown): unknown {
  if (typeof v !== 'object' || v === null) return v;
  const { difficulty, tests, slates, scraps, wish, repairs, endless, swaps, feats, daily } = newState(0);
  const saved = { difficulty, tests, slates, scraps, wish, repairs, endless, swaps, feats, daily, ...v };
  // Nothing could kill the colossus then.
  if (!('testTimes' in v) && Array.isArray(saved.tests)) Object.assign(saved, { testTimes: saved.tests.map(() => null) });
  // A wish was once just a gem type.
  return typeof saved.wish === 'string' ? { ...saved, wish: { target: saved.wish, strength: 1 } } : saved;
}

export function loadGame(slot: Slot = ''): GameState | null {
  try {
    const text = localStorage.getItem(slotKey(slot));
    if (text === null) return null;
    const state = upgrade(JSON.parse(text));
    if (!isPlayable(state)) throw new Error('Not a game');
    // Statistics are never worth losing a game for: a missing or damaged tally is rebuilt.
    return isTally(state.tally) ? state : { ...state, tally: tallyOf(state.towers) };
  } catch { /* Not a game, or storage is blocked. */ }
  clearGame(slot);
  return null;
}

const rank = (r: Result) => DIFFICULTY_ORDER.indexOf(r.difficulty ?? 'normal');
/** Among wins the harder game ranks first. */
const compare = (a: Result, b: Result) =>
  Number(b.won) - Number(a.won) || (a.won ? rank(b) - rank(a) : 0) || ((b.endless ?? 0) - (a.endless ?? 0)) || (a.won ? b.castle - a.castle : 0) || b.wave - a.wave || b.kills - a.kills;

/** Null when storage is blocked, so that nobody is told of a personal best we cannot know. */
function readResults(mode: Mode): Result[] | null {
  let text: string | null;
  try { text = localStorage.getItem(RESULTS_KEYS[mode]); } catch { return null; }
  try {
    const list: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(list) ? list.filter((r): r is Result => matches(r, RESULT_SHAPE)).sort(compare).slice(0, MAX_RESULTS) : [];
  } catch { return []; }
}

export const results = (mode: Mode = 'classic'): Result[] => readResults(mode) ?? [];

const sameGame = (a: Result, b: Result) =>
  a.seed === b.seed && a.wave === b.wave && a.won === b.won && a.castle === b.castle && a.kills === b.kills;

/** Adds how far an endless game got to the win it began with. That win stays as it was. */
export function recordEndless(state: GameState): void {
  const { seed, wave, kills } = state, mode = modeOf(state), list = readResults(mode);
  // A daily game can be won more than once: the latest win is the one that went on.
  const win = list?.filter((r) => r.won && r.seed === seed).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!list || !win) return;
  Object.assign(win, { endless: wave, kills });
  write(RESULTS_KEYS[mode], list.sort(compare));
}

/** Safe to call again for the same finished game: it is listed once and gets the same answer. */
export function recordResult(state: GameState): { record: Result; best: boolean } {
  const fresh: Result = {
    difficulty: state.difficulty,
    wave: state.wave, won: state.phase === 'won', castle: state.castle, kills: state.kills, date: new Date().toISOString(), seed: state.seed,
  };
  const mode = modeOf(state), old = readResults(mode);
  const known = old?.find((r) => sameGame(r, fresh));
  if (known) return { record: known, best: old![0] === known };
  const list = [...(old ?? []), fresh].sort(compare).slice(0, MAX_RESULTS);
  if (old) write(RESULTS_KEYS[mode], list);
  return { record: fresh, best: old !== null && list[0] === fresh };
}
