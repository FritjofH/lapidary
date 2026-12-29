import { CASTLE_HP, SIZE } from '../data/balance';
import type { Raids } from './raids';
import type { Difficulty } from '../data/difficulty';
import type { RelicId } from '../data/relics';
import type { SlateKind } from '../data/slates';
import type { GemType } from '../data/towers';
import { noFeats, type Feats } from './feats';
import { tallyOf, type Tally } from './tally';

/** place → choose → ready → wave → place … until won or lost. */
export type Phase = 'place' | 'choose' | 'ready' | 'wave' | 'won' | 'lost';

export interface Tower {
  id: number;
  x: number;
  y: number;
  kind: string;
  /** Placed this round and not yet chosen. */
  fresh: boolean;
  /** Whose gem it is while it is fresh, in a game together. */
  owner?: number;
  mvp: number;
  kills: number;
  waveDamage: number;
  totalDamage: number;
  cooldown: number;
}

/** What the player hopes for this round: a gem type, or the gems for a slate. `strength` counts from 1. */
export interface Wish { target: GemType | SlateKind; strength: number }

/** The gem a player took back in a wave, until it is placed again. */
export interface Undone { wave: number; kind: string | null }

/** A trap on the path. It keeps the same counts as a tower. */
export interface Slate extends Tower { kind: SlateKind; power: number }

/** One player's part of a round, in a game together. */
export interface Seat { phase: Phase; scraps: string[]; wish: Wish | null; gold: number; level: number; undone?: Undone; /** Ready for the wave. */ go: boolean; /** Gone for good. */ left: boolean }

/** A game on a board of its own. `board` is the number that `makeBoard` makes it from. */
export interface Expedition { board: number; relics: RelicId[]; /** To choose from before the next gem is placed. */ offer: RelicId[] | null; /** The player had this board before. */ known?: true }

/** Plain data only: this is exactly what a save file holds. */
export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  phase: Phase;
  /** The wave being prepared for or fought, from 1. */
  wave: number;
  castle: number;
  gold: number;
  level: number;
  nextId: number;
  /** 0 is free, -1 is stone, a positive number is a tower id. */
  cells: number[];
  towers: Tower[];
  kills: number;
  leaks: number;
  tally: Tally;
  difficulty: Difficulty;
  /** Scores of the damage tests so far. */
  tests: number[];
  /** Seconds it took to kill the colossus in each of those, or null where it lived. */
  testTimes: (number | null)[];
  slates: Slate[];
  /** Gems of this round that turned to stone and can still become a slate. */
  scraps: string[];
  wish: Wish | null;
  /** Missing until a gem is taken back. */
  undone?: Undone;
  repairs: number;
  /** The game is won already, and goes on for as long as the vault holds. */
  endless: boolean;
  swaps: number;
  feats: Feats;
  /** The date of a daily game, such as 2026-12-29. */
  daily: string | null;
  /** Only in a game together: everybody's part of the round, and who sits in front of this state now. See `seats.ts`. */
  seats?: Seat[];
  at?: number;
  /** Only in a race with attacks. */
  raids?: Raids;
  /** Only in an expedition. */
  expedition?: Expedition;
}

export const STONE = -1;

export const newState = (seed: number, difficulty: Difficulty = 'normal'): GameState => ({
  version: 1, seed, rng: seed >>> 0, phase: 'place', wave: 1, castle: CASTLE_HP, gold: 0, level: 1, nextId: 1,
  cells: new Array<number>(SIZE * SIZE).fill(0), towers: [], kills: 0, leaks: 0, tally: tallyOf(),
  difficulty, tests: [], testTimes: [], slates: [], scraps: [], wish: null, repairs: 0, endless: false, swaps: 0, feats: noFeats(), daily: null,
});

/** Mulberry32, with its state kept in the save. */
export function random(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Dice for one gem. They depend on nothing the player does, so one seed brings everyone the same gems. */
export const gemDice = ({ seed, wave, at = 0 }: GameState, index: number) =>
  ({ rng: (seed + Math.imul(wave, 0x9e3779b1) + Math.imul(index, 0x85ebca77) + Math.imul(at, 0xc2b2ae3d)) >>> 0 });

export const towerById = (s: GameState, id: number) => s.towers.find((t) => t.id === id);
