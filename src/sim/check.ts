import { MAX_MVP } from '../data/balance';
import { TOWERS } from '../data/towers';
import type { Creep } from './combat';
import type { Game } from './game';
import { emptyCells, type Board } from './board';
import { findRoute, cellIndex } from './grid';
import { boardOf } from './makeBoard';
import { slateSpot } from './slates';
import { vaultOf } from './relics';
import { allSeats, gemsPerRound } from './seats';
import { STONE, type GameState, type Phase } from './state';

/** New gems of each player, with the phase that player is in. */
const rounds = (s: GameState): { fresh: number; phase: Phase }[] =>
  (s.seats ? allSeats(s) : [s]).map(({ phase }, i) => ({ phase, fresh: s.towers.filter((t) => t.fresh && (t.owner ?? 0) === i).length }));

/** What each player holds: gold, and new gems. */
function brokenHands(s: GameState): string[] {
  const all = gemsPerRound(s), hands = s.seats ? allSeats(s) : [s];
  // Somebody who had all their gems when another player left does not get the extra one before the next round.
  const least = s.seats?.some((seat) => seat.left) ? 1 : all;
  const allowed: Partial<Record<Phase, [number, number]>> = { choose: [least, all], place: [0, all - 1] };
  const fits = ({ fresh, phase }: { fresh: number; phase: Phase }) => { const [min, max] = allowed[phase] ?? [0, 0]; return fresh >= min && fresh <= max; };
  return [
    ...hands.filter(({ gold }) => !((gold >= 0 || s.raids) && Number.isFinite(gold))).map(({ gold }) => `gold is ${gold}`),
    ...rounds(s).filter((r) => !fits(r)).map(({ fresh, phase }) => `${fresh} new gems in phase ${phase}`),
  ];
}

const brokenCreep = (c: Creep): string[] => [
  ...(Number.isFinite(c.hp) && c.hp <= c.maxHp ? [] : [`creep ${c.id} has ${c.hp} hp`]),
  ...(Number.isFinite(c.x) && Number.isFinite(c.y) ? [] : [`creep ${c.id} is nowhere`]),
];

function brokenTowers(s: GameState): string[] {
  const bad: string[] = [];
  const rule = (ok: boolean, text: string) => { if (!ok) bad.push(text); };
  for (const t of s.towers) {
    rule(TOWERS[t.kind] !== undefined, `unknown tower ${t.kind}`);
    rule(s.cells[cellIndex(t.x, t.y)] === t.id, `tower ${t.id} is not on its cell`);
    rule(t.mvp >= 0 && t.mvp <= MAX_MVP, `tower ${t.id} has ${t.mvp} MVP stacks`);
    rule(Number.isFinite(t.totalDamage), `tower ${t.id} has damage ${t.totalDamage}`);
  }
  return bad;
}

/** Rocks and ponds lie where the board has them, and the entrance, checkpoints and vault are clear. */
function brokenGround({ cells }: GameState, board: Board): string[] {
  const own = emptyCells(board), isRight = (cell: number, i: number) => (own[i] !== 0 || cell < STONE ? cell === own[i] : cell === 0 || !board.reserved.has(i));
  return cells.every(isRight) ? [] : ['the ground is not that of the board'];
}

/** Everything that must hold at any moment of any game. Returns the broken rules. */
export function brokenRules(game: Game): string[] {
  const s = game.state, board = boardOf(s), bad = [...brokenHands(s), ...brokenTowers(s), ...brokenGround(s, board), ...(game.combat?.creeps ?? []).flatMap(brokenCreep)];
  const rule = (ok: boolean, text: string) => { if (!ok) bad.push(text); };

  rule(findRoute(s.cells, board) !== null, 'the path is sealed');
  rule(s.castle >= 0 && Number.isFinite(s.castle), `castle is ${s.castle}`);
  rule(s.phase === 'wave' || s.castle <= vaultOf(s), `castle is over full: ${s.castle}`);
  rule((s.phase === 'lost') === (s.castle === 0), `phase ${s.phase} with castle ${s.castle}`);
  rule(new Set(s.towers.map((t) => t.id)).size === s.towers.length, 'two towers share an id');
  rule(s.cells.filter((c) => c > 0).length === s.towers.length, 'a cell points to a tower that is gone');
  for (const o of s.slates) rule(slateSpot(s, o.x, o.y, o) === null, `slate ${o.id} lies in a bad place`);
  rule(new Set([...s.towers, ...s.slates].map((t) => t.id)).size === s.towers.length + s.slates.length, 'a slate shares an id');
  return bad;
}
