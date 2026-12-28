import { RECIPES, TOWERS, type Effect } from '../data/towers';
import type { Command, Game } from './game';
import { SIZE, WAYPOINTS, type Point } from '../data/balance';
import { canBuild, cellIndex, inside, isReserved } from './grid';
import { progress, recipesFor } from './recipes';
import { isBuilding, levelCost, mergeResult } from './round';
import type { GameState, Tower } from './state';

/** `naive` keeps the strongest gem it sees. `planner` also collects parts for recipes. */
export type BotStyle = 'naive' | 'planner';

/** Checkpoints to wall in, in order. */
const SPIRALS = [4, 3, 2, 5, 1];
const SPIRAL_ARMS = 8;

/**
 * Walls of a one-cell corridor that spirals out from a checkpoint. Creeps have to walk it in and out again,
 * so it gains far more than a wall they can go around. Inner walls come first: each part works on its own.
 */
function spiralWalls(center: Point): Point[] {
  const corridor = spiral(center), open = new Set(corridor.map(key));
  const mouth = corridor[corridor.length - 1];
  const isWall = (p: Point) => inside(p.x, p.y) && !isReserved(p.x, p.y) && !open.has(key(p)) && p.y >= mouth.y;
  const walls = new Map(corridor.slice(0, -1).flatMap(around).filter(isWall).map((p) => [key(p), p]));
  return [...walls.values()];
}

const key = (p: Point) => cellIndex(p.x, p.y);
const around = (c: Point): Point[] => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ x: c.x + dx, y: c.y + dy })));

function spiral(center: Point): Point[] {
  const cells = [center], at = { ...center };
  for (let arm = 0; arm < SPIRAL_ARMS; arm++) {
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][arm % 4];
    for (let step = 0; step < 2 * (Math.floor(arm / 2) + 1); step++) cells.push({ x: (at.x += dx), y: (at.y += dy) });
  }
  return cells;
}

const MAZE: Point[] = SPIRALS.flatMap((i) => spiralWalls(WAYPOINTS[i]));

export function nextMazeCell(cells: readonly number[]): Point {
  const planned = MAZE.find((p) => canBuild(cells, p.x, p.y) === null);
  if (planned) return planned;
  for (let i = 0; i < cells.length; i++) {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    if (canBuild(cells, x, y) === null) return { x, y };
  }
  throw new Error('No free cell left');
}

const AURA_WORTH = { speed: 120, damage: 120, crit: 120, range: 25 };
const CURSE_WORTH = { armor: 5, slow: 150, magic: 150 };

type Worth = { [K in Effect['k']]: (e: Extract<Effect, { k: K }>, dps: number) => number };
/** Rough worth of each effect, in damage per second. */
const WORTH: Worth = {
  poison: (e) => e.dps * 2,
  burn: (e) => e.dps * 3,
  multi: (e, dps) => dps * (Math.min(e.targets, 6) - 1) * 0.7,
  cleave: (e, dps) => dps * e.pct * 1.5,
  crit: (e, dps) => dps * e.chance * (e.mult - 1),
  chain: (e) => e.chance * e.damage * 3,
  slow: (e) => 15 + e.pct * 60,
  stun: (e) => e.chance * 300,
  armor: (e) => e.amount * 4,
  curse: (e) => e.amount * CURSE_WORTH[e.stat] * (e.airOnly ? 0.4 : 1),
  aura: (e) => e.amount * AURA_WORTH[e.stat],
  airBonus: (_, dps) => dps * 0.2,
  greed: () => 80,
  mend: () => 40,
};
const effectPower = (e: Effect, dps: number) => (WORTH[e.k] as (e: Effect, dps: number) => number)(e, dps);

export function power(kind: string): number {
  const def = TOWERS[kind], dps = def.damage / def.rate;
  return def.effects.reduce((sum, e) => sum + effectPower(e, dps), dps);
}

/** How much closer a kept gem brings the recipes that still miss it. */
function partValue(s: GameState, kind: string): number {
  let best = 0;
  RECIPES.forEach((r, i) => {
    if (!r.in.includes(kind)) return;
    const p = progress(s, i, false);
    if (!r.in.some((k, j) => k === kind && !p.have[j])) return;
    const share = (r.in.length - p.missing + 1) / r.in.length;
    best = Math.max(best, power(r.out) * share ** 4);
  });
  return best;
}

function choices(s: GameState, t: Tower): { command: Command; kind: string }[] {
  const list: { command: Command; kind: string }[] = [{ command: { type: 'keep', id: t.id }, kind: t.kind }];
  for (const count of [2, 4] as const) {
    const kind = mergeResult(s, t, count);
    if (kind) list.push({ command: { type: 'merge', id: t.id, count }, kind });
  }
  for (const recipe of recipesFor(s, t.id)) list.push({ command: { type: 'combine', id: t.id, recipe }, kind: RECIPES[recipe].out });
  return list;
}

function choose(s: GameState, style: BotStyle): Command {
  const value = (kind: string) => power(kind) + (style === 'planner' ? partValue(s, kind) : 0);
  const list = s.towers.filter((t) => t.fresh).flatMap((t) => choices(s, t));
  return list.reduce((a, b) => (value(b.kind) > value(a.kind) ? b : a)).command;
}

function upgradeKept(s: GameState): Command | null {
  for (const t of s.towers)
    for (const recipe of recipesFor(s, t.id)) {
      const spent = RECIPES[recipe].in.reduce((sum, k) => sum + power(k), 0);
      if (power(RECIPES[recipe].out) > spent * 0.8) return { type: 'combine', id: t.id, recipe };
    }
  return null;
}

/** The bot's next command, or null while a wave runs or the game is over. */
export function nextMove(game: Game, style: BotStyle): Command | null {
  const s = game.state;
  if (!isBuilding(s)) return null;
  if (s.gold >= (levelCost(s) ?? Infinity)) return { type: 'upgradeOdds' };
  if (s.phase === 'place') return { type: 'place', ...nextMazeCell(s.cells) };
  if (s.phase === 'choose') return choose(s, style);
  return (style === 'planner' && upgradeKept(s)) || { type: 'startWave' };
}
