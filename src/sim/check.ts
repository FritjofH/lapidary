import { CASTLE_HP, MAX_MVP } from '../data/balance';
import { TOWERS } from '../data/towers';
import type { Game } from './game';
import { cellIndex, findRoute, isReserved } from './grid';
import { slateSpot } from './slates';
import { allSeats, gemsPerRound } from './seats';
import { STONE, type GameState, type Phase } from './state';

/** New gems of each player, with the phase that player is in. */
const rounds = (s: GameState): { fresh: number; phase: Phase }[] =>
  (s.seats ? allSeats(s) : [s]).map(({ phase }, i) => ({ phase, fresh: s.towers.filter((t) => t.fresh && (t.owner ?? 0) === i).length }));

/** Everything that must hold at any moment of any game. Returns the broken rules. */
export function brokenRules(game: Game): string[] {
  const s = game.state, bad: string[] = [];
  const rule = (ok: boolean, text: string) => { if (!ok) bad.push(text); };
  const all = gemsPerRound(s);

  rule(findRoute(s.cells) !== null, 'the path is sealed');
  rule(s.gold >= 0 && Number.isFinite(s.gold), `gold is ${s.gold}`);
  rule(s.castle >= 0 && Number.isFinite(s.castle), `castle is ${s.castle}`);
  rule(s.phase === 'wave' || s.castle <= CASTLE_HP, `castle is over full: ${s.castle}`);
  for (const { fresh, phase } of rounds(s)) rule(fresh === (phase === 'choose' ? all : phase === 'place' ? Math.min(fresh, all - 1) : 0), `${fresh} new gems in phase ${phase}`);
  rule((s.phase === 'lost') === (s.castle === 0), `phase ${s.phase} with castle ${s.castle}`);
  rule(new Set(s.towers.map((t) => t.id)).size === s.towers.length, 'two towers share an id');
  for (const t of s.towers) {
    rule(TOWERS[t.kind] !== undefined, `unknown tower ${t.kind}`);
    rule(s.cells[cellIndex(t.x, t.y)] === t.id, `tower ${t.id} is not on its cell`);
    rule(!isReserved(t.x, t.y), `tower ${t.id} stands on the path's own ground`);
    rule(t.mvp >= 0 && t.mvp <= MAX_MVP, `tower ${t.id} has ${t.mvp} MVP stacks`);
    rule(Number.isFinite(t.totalDamage), `tower ${t.id} has damage ${t.totalDamage}`);
  }
  rule(s.cells.filter((c) => c !== 0 && c !== STONE).length === s.towers.length, 'a cell points to a tower that is gone');
  for (const o of s.slates) rule(slateSpot(s, o.x, o.y, o) === null, `slate ${o.id} lies in a bad place`);
  rule(new Set([...s.towers, ...s.slates].map((t) => t.id)).size === s.towers.length + s.slates.length, 'a slate shares an id');
  for (const c of game.combat?.creeps ?? []) {
    rule(Number.isFinite(c.hp) && c.hp <= c.maxHp, `creep ${c.id} has ${c.hp} hp`);
    rule(Number.isFinite(c.x) && Number.isFinite(c.y), `creep ${c.id} is nowhere`);
  }
  return bad;
}
