import { SIZE } from '../data/balance';
import { DIFFICULTIES, type Difficulty } from '../data/difficulty';
import { isPack, type PackId } from '../data/raids';

/** Raise this when two versions can no longer play together: other messages, or other rules of the game. */
export const PROTOCOL = 4;
export const MOST_PLAYERS = 4;
export const NAME = { shortest: 3, longest: 8 };

/** `vs`: everyone has a maze of their own. `coop`: all build one maze. */
export type Mode = 'vs' | 'coop';
export interface Score { wave: number; castle: number; kills: number; damage: number; state: 'playing' | 'won' | 'lost' }
export interface Player { seat: number; name: string; here: boolean; /** Gone for good. */ left: boolean; score: Score | null }
/** A place on the board, in cells. */
export type Spot = [x: number, y: number];
/** What a ping can say about a place. */
export const PING_KINDS = ['build', 'open', 'keep', 'look'] as const;
export type PingKind = (typeof PING_KINDS)[number];

/** `attacks`: a race in which players can send creatures at each other. */
export interface RoomInfo { code: string; mode: Mode; attacks: boolean; difficulty: Difficulty; seed: number; started: boolean; players: Player[]; speed: number; paused: boolean }

/** A move of the game. The relay passes it on without looking inside. */
export type Move = { type: string };
/** The move by which the relay lets a game go on without a player. Nobody can send it as a move of their own. */
export const SKIP = 'skip';
/** The move by which a player leaves the game for good. It comes from the relay as well. */
export const LEFT = 'left';
/** `tick` says when it happens, and `n` counts the moves of a room from 0. */
export interface Stamped { n: number; tick: number; seat: number; move: Move }

/** `spare` is for a key from an earlier visit: it may only take a seat where nobody sits now. */
export interface Hello { t: 'hello'; v: number; name: string; key: string; spare: boolean; moves: number; tick: number }
export type ToRelay =
  | Hello
  | { t: 'start' }
  /** The first player shows somebody the door, before the start. */
  | { t: 'remove'; seat: number }
  | { t: 'move'; move: Move }
  /** Go on without a player who is away. */
  | { t: 'skip'; seat: number }
  | { t: 'score'; score: Score }
  | { t: 'pace'; speed: number; paused: boolean }
  /** A wave began or ended in this player's copy of the game. `print` is the fingerprint after it. */
  | { t: 'running'; wave: number }
  | { t: 'rest'; wave: number; print: string }
  /** Where this player points, or null when that is not at the board. */
  | { t: 'point'; at: Spot | null }
  /** Says something about a place, for a moment. */
  | { t: 'ping'; at: Spot; kind: PingKind }
  /** Asks for an attack. It happens when the relay tells everyone about it. */
  | { t: 'raid'; to: number; pack: PackId }
  | { t: 'leave' };

export type FromRelay =
  | { t: 'room'; room: RoomInfo; you: number }
  | { t: 'moves'; list: Stamped[]; tick: number }
  | { t: 'tick'; tick: number }
  | { t: 'point'; seat: number; at: Spot | null }
  | { t: 'ping'; seat: number; at: Spot; kind: PingKind }
  /** This copy went its own way: build it again from the moves. */
  | { t: 'again' }
  | { t: 'no'; why: string };

type Fields = Record<string, unknown>;
type Check = (v: unknown) => boolean;
const whole = (min: number, max: number): Check => (v) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const matches = (v: unknown, shape: Record<string, Check>): v is Fields =>
  typeof v === 'object' && v !== null && Object.entries(shape).every(([key, ok]) => ok((v as Fields)[key]));

const FAR = 1e9, wave = whole(0, 999);
export const isName: Check = (v) => typeof v === 'string' && new RegExp(`^[\\p{L}\\p{N}]{${NAME.shortest},${NAME.longest}}$`, 'u').test(v);
export const isMode = (v: unknown): v is Mode => v === 'vs' || v === 'coop';
export const isDifficulty = (v: unknown): v is Difficulty => typeof v === 'string' && Object.hasOwn(DIFFICULTIES, v);
const SCORE: Record<string, Check> = {
  wave, castle: whole(0, FAR), kills: whole(0, FAR), damage: (v) => Number.isFinite(v) && (v as number) >= 0,
  state: (v) => v === 'playing' || v === 'won' || v === 'lost',
};

const onBoard: Check = (v) => Number.isFinite(v) && (v as number) >= -1 && (v as number) <= SIZE;

const isSpot: Check = (v) => Array.isArray(v) && v.length === 2 && v.every(onBoard);
const seat = whole(0, MOST_PLAYERS - 1);

const SHAPES: Record<ToRelay['t'], Record<string, Check>> = {
  hello: { v: whole(0, FAR), name: isName, key: (v) => typeof v === 'string' && /^[\w-]{16,64}$/.test(v), spare: (v) => typeof v === 'boolean', moves: whole(0, FAR), tick: whole(0, FAR) },
  start: {}, leave: {},
  remove: { seat }, skip: { seat }, raid: { to: seat, pack: isPack },
  move: { move: (v) => matches(v, { type: (t) => typeof t === 'string' && t !== SKIP && t !== LEFT }) },
  score: { score: (v) => matches(v, SCORE) },
  pace: { speed: whole(1, 8), paused: (v) => typeof v === 'boolean' },
  running: { wave },
  point: { at: (v) => v === null || isSpot(v) },
  ping: { at: isSpot, kind: (v) => (PING_KINDS as readonly unknown[]).includes(v) },
  rest: { wave, print: (v) => typeof v === 'string' && v.length <= 16 },
};

/** The longest message a player may send. */
const LONGEST = 1000;

/** Reads what a player sent. Null for anything that is not a proper message. */
export function readMessage(text: unknown): ToRelay | null {
  if (typeof text !== 'string' || text.length > LONGEST) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  const kind = (v as { t?: unknown } | null)?.t;
  return typeof kind === 'string' && Object.hasOwn(SHAPES, kind) && matches(v, SHAPES[kind as ToRelay['t']]) ? (v as unknown as ToRelay) : null;
}

const WORDS = ['AGATE', 'AMBER', 'BERYL', 'CORAL', 'JADE', 'ONYX', 'OPAL', 'PEARL', 'QUARTZ', 'RUBY', 'TOPAZ', 'ZIRCON'];
/** A code that is easy to say out loud, such as RUBY-482107. Ten million of them make guessing hopeless. `dice` gives numbers from 0 up to 1. */
export const makeCode = (dice: () => number) => `${WORDS[Math.floor(dice() * WORDS.length)]}-${100_000 + Math.floor(dice() * 900_000)}`;

/** Finds the code in what somebody typed or pasted, also without the dash or as a whole link. */
export function readCode(text: string): string | null {
  const found = /([a-z]+)[\s-]*(\d{6})\s*$/i.exec(text.trim()), word = found?.[1].toUpperCase();
  return found && WORDS.includes(word!) ? `${word}-${found[2]}` : null;
}
