import { RECIPES, TOWERS, type Effect } from '../data/towers';
import type { Command, Game } from './game';
import { REPAIR_HP, repairCost, SIZE, swapCost, type Point } from '../data/balance';
import { CLASSIC, type Board } from './board';
import { canBuild, cellIndex, inside, isReserved } from './grid';
import { boardOf } from './makeBoard';
import { progress, recipesFor } from './recipes';
import { perksOf, slatePrice, vaultOf } from './relics';
import { ownGems } from './seats';
import { isBuilding, levelCost, mergeResult } from './round';
import { slateOffers, slateSpot } from './slates';
import type { GameState, Tower } from './state';

/** `naive` keeps the strongest gem it sees. `planner` also collects parts for recipes. `expert` also lays slates, swaps towers and repairs the vault. */
export type BotStyle = 'naive' | 'planner' | 'expert';

/** Checkpoints to wall in, in order. */
const SPIRALS = [4, 3, 2, 5, 1];
const SPIRAL_ARMS = 8;

/**
 * Walls of a one-cell corridor that spirals out from a checkpoint. Creeps have to walk it in and out again,
 * so it gains far more than a wall they can go around. Inner walls come first: each part works on its own.
 */
function spiralWalls(center: Point, board: Board): Point[] {
  const corridor = spiral(center), open = new Set(corridor.map(key));
  const mouth = corridor[corridor.length - 1];
  const isWall = (p: Point) => inside(p.x, p.y) && !isReserved(p.x, p.y, board) && !open.has(key(p)) && p.y >= mouth.y;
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

interface Maze { walls: Point[]; cells: Set<number> }
const mazes = new WeakMap<Board, Maze>();
function mazeOn(board: Board): Maze {
  const known = mazes.get(board);
  if (known) return known;
  const walls = SPIRALS.flatMap((i) => spiralWalls(board.waypoints[i], board)), maze = { walls, cells: new Set(walls.map(key)) };
  mazes.set(board, maze);
  return maze;
}

export function nextMazeCell(cells: readonly number[], taken: readonly Point[] = [], board = CLASSIC): Point {
  const free = (p: Point) => !taken.some((o) => o.x === p.x && o.y === p.y) && canBuild(cells, p.x, p.y, board) === null;
  const planned = mazeOn(board).walls.find(free);
  if (planned) return planned;
  for (let i = 0; i < cells.length; i++) {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    if (free({ x, y })) return { x, y };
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
  spores: (e) => e.dps,
  hold: (e) => e.time * 40,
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
  const value = (kind: string) => power(kind) + (style !== 'naive' ? partValue(s, kind) : 0);
  const list = ownGems(s).flatMap((t) => choices(s, t));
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

/** Better odds pay off for the whole game, so the first levels come before any slate. */
const SLATE_LEVEL = 5;

/** Where a slate meets creatures most often: the free cell with the most of the walk close by. */
function busiestCell({ state: s, route }: Game): Point | null {
  const near = (p: Point) => route.filter((o) => Math.hypot(o.x - p.x, o.y - p.y) <= 1.6).length;
  const planned = mazeOn(boardOf(s)).cells, spots = route.filter((p) => slateSpot(s, p.x, p.y) === null && !planned.has(key(p)));
  return spots.length === 0 ? null : spots.reduce((a, b) => (near(b) > near(a) ? b : a));
}

function layBest(game: Game): Command | null {
  const s = game.state;
  if (s.level < SLATE_LEVEL || s.gold < slatePrice(s)) return null;
  const offer = slateOffers(s).find((o) => o.kind !== 'gale' && o.power >= s.level), cell = offer && busiestCell(game);
  return cell ? { type: 'slate', slate: offer.kind, ...cell } : null;
}

/** How much a swap has to improve the pair for the bot to pay for it. */
const SWAP_GAIN = 1.25;

/** The swap that brings the strongest towers closest to the most of the walk. */
function bestSwap({ state: s, route }: Game): Command | null {
  // Better odds are worth more, so those are saved for first.
  if (!perksOf(s).swap || levelCost(s) !== null || s.gold < swapCost(s.swaps)) return null;
  const spots = s.towers.map((t) => ({ t, worth: power(t.kind), range: Math.max(TOWERS[t.kind].range, 3) }));
  const covers = (range: number, at: Point) => route.filter((p) => Math.hypot(p.x - at.x, p.y - at.y) <= range).length;
  const pairs = spots.flatMap((a, i) => spots.slice(i + 1).map((b) => {
    const now = a.worth * covers(a.range, a.t) + b.worth * covers(b.range, b.t);
    return { id: a.t.id, other: b.t.id, now, gain: a.worth * covers(a.range, b.t) + b.worth * covers(b.range, a.t) - now };
  }));
  const best = pairs.reduce<(typeof pairs)[number] | null>((top, p) => (p.gain > (top?.gain ?? 0) ? p : top), null);
  return best && best.gain > best.now * (SWAP_GAIN - 1) ? { type: 'swap', id: best.id, other: best.other } : null;
}

function spendGold(game: Game): Command | null {
  const s = game.state, worn = s.castle <= vaultOf(s) - 4 * REPAIR_HP;
  return worn && s.gold >= repairCost(s.repairs) ? { type: 'repair' } : bestSwap(game) ?? layBest(game);
}

/** The bot's next command, or null while a wave runs or the game is over. */
export function nextMove(game: Game, style: BotStyle): Command | null {
  const s = game.state;
  if (!isBuilding(s)) return null;
  if (s.expedition?.offer) return { type: 'relic', relic: s.expedition.offer[0] };
  if (s.gold >= (levelCost(s) ?? Infinity)) return { type: 'upgradeOdds' };
  if (s.phase === 'place') return { type: 'place', ...nextMazeCell(s.cells, s.slates, boardOf(s)) };
  if (s.phase === 'choose') return choose(s, style);
  if (style === 'naive') return { type: 'startWave' };
  return upgradeKept(s) ?? (style === 'expert' ? spendGold(game) : null) ?? { type: 'startWave' };
}
