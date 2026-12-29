import { DIFFICULTY_ORDER, type Difficulty } from '../data/difficulty';
import { WAVES } from '../data/waves';
import { dailySeed } from '../sim/dailySeed';
import { fingerprint } from '../sim/fingerprint';
import { Game, type Command } from '../sim/game';
import type { GameState } from '../sim/state';
import { Lockstep } from './lockstep';
import { isDifficulty, isName, PROTOCOL, type Move, type Stamped } from './messages';

export const LISTS = ['solo', 'daily', 'vs', 'coop', 'expedition'] as const;
export type List = (typeof LISTS)[number];
export const isList = (v: unknown): v is List => (LISTS as readonly unknown[]).includes(v);

/** A move with the tick of the fights at which it was made. */
export type Taped = [tick: number, move: Move];
export interface Tape { ticks: number; moves: Taped[] }

/** What a player sends in: never a score, only what they did. The server plays it again to see how it ended. */
export type Entry =
  | { v: number; kind: 'solo'; name: string; seed: number; difficulty: Difficulty; tape: Tape }
  | { v: number; kind: 'expedition'; name: string; seed: number; difficulty: Difficulty; board: number; tape: Tape }
  | { v: number; kind: 'daily'; name: string; day: string; tape: Tape }
  | { v: number; kind: 'vs'; code: string; key: string; tape: Tape }
  | { v: number; kind: 'coop'; code: string; key: string };

export interface Row { names: string; difficulty: Difficulty; won: boolean; wave: number; castle: number; kills: number; endless: number }
/** `game` is the same for two reports of one game. */
export interface Verdict { row: Omit<Row, 'names'>; game: string }

/**
 * Entries from this PROTOCOL on are still judged as they were played. Raise it to PROTOCOL whenever the same moves lead to another game (`tests/exact.test.ts` fails then),
 * and only then: a game that began before an update would be refused.
 */
const SAME_RULES_SINCE = 2;

/** Limits far beyond any real game, so that nobody can keep the server busy. */
export const LONGEST_ENTRY = 400_000;
const MOST_MOVES = 5000, MOST_TICKS = 600_000;

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown, most: number) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= most;
const isText = (v: unknown) => typeof v === 'string' && v.length <= 64;
const isTaped = (v: unknown) => Array.isArray(v) && v.length === 2 && isCount(v[0], MOST_TICKS) && isObject(v[1]) && typeof v[1].type === 'string';
export const isTape = (v: unknown): v is Tape => isObject(v) && isCount(v.ticks, MOST_TICKS) && Array.isArray(v.moves) && v.moves.length <= MOST_MOVES && v.moves.every(isTaped);
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

const inRoom = (e: Fields) => isText(e.code) && isText(e.key);
const isAlone = (e: Fields) => isName(e.name) && isCount(e.seed, 0xffffffff) && isDifficulty(e.difficulty) && isTape(e.tape);
const PROPER: Record<List, (e: Fields) => boolean> = {
  solo: isAlone,
  expedition: (e) => isAlone(e) && isCount(e.board, 0xffffffff),
  daily: (e) => isName(e.name) && isDay(e.day) && isTape(e.tape),
  vs: (e) => inRoom(e) && isTape(e.tape),
  coop: inRoom,
};

export function readEntry(text: string): Entry | null {
  if (text.length > LONGEST_ENTRY) return null;
  let e: unknown;
  try { e = JSON.parse(text); } catch { return null; }
  return isObject(e) && isCount(e.v, PROTOCOL) && (e.v as number) >= SAME_RULES_SINCE && isList(e.kind) && PROPER[e.kind](e) ? (e as unknown as Entry) : null;
}

const asSent = ({ moves }: Tape): Stamped[] => moves.map(([tick, move], n) => ({ n, tick, seat: 0, move }));
const isOver = (s: GameState) => s.phase === 'won' || s.phase === 'lost';

/** Plays a game again from its moves. A game that was abandoned counts for the wave it had reached. Null when not even the first wave was over. */
export function judge(begin: () => Game, moves: readonly Stamped[], ticks: number): Verdict | null {
  // The first round tells one game from another, however far each report of it goes.
  let end: { castle: number; won: boolean } | null = null, print = '';
  const look = ({ state: s }: Game) => { if (!end && isOver(s)) end = { castle: s.castle, won: s.phase === 'won' }; };
  const copy = new Lockstep(begin, {
    moved: () => {}, send: () => {},
    tick: (game) => { print ||= fingerprint(game.state); game.tick(); if (game.combat) game.combat.events.length = 0; look(game); },
  });
  if (!copy.hear(moves, Math.min(ticks, MOST_TICKS))) return null;
  copy.catchUp();
  const { state: s } = copy.game;
  if (s.wave === 1 && !isOver(s)) return null;
  // TypeScript cannot see that `look` sets it.
  const { castle, won } = (end as { castle: number; won: boolean } | null) ?? { castle: s.castle, won: false };
  return { game: `${s.seed}.${print}`, row: { difficulty: s.difficulty, won, wave: Math.min(s.wave, WAVES.length), castle, kills: s.kills, endless: s.endless ? s.wave : 0 } };
}

export const judgeAlone = (seed: number, difficulty: Difficulty, tape: Tape) => judge(() => Game.begin(seed, difficulty), asSent(tape), tape.ticks);
export const judgeExpedition = (seed: number, difficulty: Difficulty, board: number, tape: Tape) => judge(() => Game.expedition(seed, difficulty, board), asSent(tape), tape.ticks);
export function judgeDaily(day: string, tape: Tape) {
  return judge(() => { const game = Game.begin(dailySeed(day), 'normal'); game.state.daily = day; return game; }, asSent(tape), tape.ticks);
}

/** A win first, the harder the better, then the longest endless game, the fullest vault, the furthest wave and the most kills. */
export const weigh = (r: Omit<Row, 'names'>): number[] =>
  [Number(r.won), r.won ? DIFFICULTY_ORDER.indexOf(r.difficulty) : 0, r.endless, r.won ? r.castle : 0, r.wave, r.kills];

export const taped = (tick: number, c: Command): Taped => [tick, { ...c }];
