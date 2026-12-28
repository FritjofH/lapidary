import { RECIPES, TOWERS, type Effect } from '../data/towers';
import type { Command, Game } from './game';
import { SIZE, WAYPOINTS, type Point } from '../data/balance';
import { canBuild, cellIndex, inside, isReserved } from './grid';
import { progress, recipesFor } from './recipes';
import { levelCost, mergeResult } from './round';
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
  const corridor = [center];
  const at = { ...center };
  const turns = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let arm = 0; arm < SPIRAL_ARMS; arm++) {
    const [dx, dy] = turns[arm % 4];
    for (let step = 0; step < 2 * (Math.floor(arm / 2) + 1); step++) corridor.push({ x: (at.x += dx), y: (at.y += dy) });
  }
  const open = new Set(corridor.map((p) => cellIndex(p.x, p.y)));
  // The mouth of the corridor stays free.
  const end = corridor[corridor.length - 1];
  const walls = new Map<number, Point>();
  for (const c of corridor.slice(0, -1))
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const p = { x: c.x + dx, y: c.y + dy }, i = cellIndex(p.x, p.y);
        if (inside(p.x, p.y) && !open.has(i) && !isReserved(p.x, p.y) && !(p.y < end.y)) walls.set(i, p);
      }
  return [...walls.values()];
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

function effectPower(e: Effect, dps: number): number {
  switch (e.k) {
    case 'poison': return e.dps * 2;
    case 'burn': return e.dps * 3;
    case 'multi': return dps * (Math.min(e.targets, 6) - 1) * 0.7;
    case 'cleave': return dps * e.pct * 1.5;
    case 'crit': return dps * e.chance * (e.mult - 1);
    case 'chain': return e.chance * e.damage * 3;
    case 'slow': return 15 + e.pct * 60;
    case 'stun': return e.chance * 300;
    case 'armor': return e.amount * 4;
    case 'curse': return (e.stat === 'armor' ? e.amount * 5 : e.amount * 150) * (e.airOnly ? 0.4 : 1);
    case 'aura': return e.amount * (e.stat === 'range' ? 25 : 120);
    case 'airBonus': return dps * 0.2;
    case 'greed': return 80;
    case 'mend': return 40;
  }
}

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
  const s = game.state, cost = levelCost(s);
  if (s.phase === 'wave' || s.phase === 'won' || s.phase === 'lost') return null;
  if (cost !== null && s.gold >= cost) return { type: 'upgradeOdds' };
  if (s.phase === 'choose') return choose(s, style);
  if (s.phase === 'ready') return (style === 'planner' && upgradeKept(s)) || { type: 'startWave' };
  return { type: 'place', ...nextMazeCell(s.cells) };
}
