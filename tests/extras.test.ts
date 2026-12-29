import { beforeEach, describe, expect, it, vi } from 'vitest';
import { killBonus, SIZE, swapCost } from '../src/data/balance';
import { RECIPES } from '../src/data/towers';
import { dailyGame, playedDays, today, tries } from '../src/daily';
import { bestEndless, history, remember } from '../src/history';
import { cursorAt } from '../src/preview';
import { loadGame, recordEndless, recordResult, results, saveGame } from '../src/save';
import { brokenRules } from '../src/sim/check';
import { buildFighters } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { newState, type GameState } from '../src/sim/state';
import { awards } from '../src/ui/awards';
import { dailyLine } from '../src/ui/dailyPage';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const SPOTS = [[10, 25], [12, 25], [14, 25], [10, 27], [12, 27]] as const;
const placeFive = (g: Game, row = 0) => SPOTS.map(([x, y]) => { expect(g.dispatch({ type: 'place', x, y: y + row })).toBeNull(); return g.state.towers.at(-1)!.kind; });

/** A game with towers of these kinds, all kept. */
function standing(...kinds: string[]) {
  const g = new Game(5), s = g.state;
  kinds.forEach((kind, i) => {
    const id = s.nextId++, x = 10 + 2 * i, y = 25;
    s.towers.push({ id, x, y, kind, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 });
    s.cells[y * SIZE + x] = id;
  });
  s.gold = 500;
  return g;
}

describe('kills', () => {
  it('add ten percent for every ten, up to 120', () => {
    expect([0, 9, 10, 55, 119, 120, 900].map(killBonus).map((v) => Math.round(v * 100))).toEqual([0, 0, 10, 50, 110, 120, 120]);
  });
  it('raise the damage of a tower', () => {
    const g = standing('R3'), damage = () => buildFighters(g.state.towers)[0].damage, before = damage();
    g.state.towers[0].kills = 40;
    expect(damage()).toBeCloseTo(before * 1.4);
  });
  it('add up when gems are combined', () => {
    const recipe = RECIPES.findIndex((r) => r.out === 'silver'), g = standing(...RECIPES[recipe].in);
    g.state.towers.forEach((t, i) => { t.kills = 10 * (i + 1); });
    expect(g.dispatch({ type: 'combine', id: g.state.towers[0].id, recipe })).toBeNull();
    expect(g.state.towers).toMatchObject([{ kind: 'silver', kills: 60 }]);
  });
});

describe('a swap', () => {
  it('trades places, costs more each time, and leaves the maze alone', () => {
    const g = standing('R3', 'B3'), [a, b] = g.state.towers, route = JSON.stringify(g.route);
    expect(g.dispatch({ type: 'swap', id: a.id, other: b.id })).toBeNull();
    expect([a.x, b.x, g.state.gold]).toEqual([12, 10, 500 - swapCost(0)]);
    g.dispatch({ type: 'swap', id: a.id, other: b.id });
    expect([a.x, b.x, g.state.gold]).toEqual([10, 12, 500 - swapCost(0) - swapCost(1)]);
    expect([brokenRules(g), JSON.stringify(new Game(1, g.state).route)]).toEqual([[], route]);
  });
  it('is refused without gold, with itself, with a new gem, and during a wave', () => {
    const g = standing('R3', 'B3'), [a, b] = g.state.towers, swap = (other: number) => g.dispatch({ type: 'swap', id: a.id, other });
    expect([swap(a.id), swap(0), swap(-1)].every((m) => m?.includes('another tower'))).toBe(true);
    b.fresh = true;
    expect(swap(b.id)).toMatch('another tower');
    b.fresh = false;
    g.state.gold = 1;
    expect(swap(b.id)).toMatch('gold');
    g.state.phase = 'wave';
    expect(swap(b.id)).toMatch('between waves');
  });
  it('shows on the pointer which towers fit', () => {
    const g = standing('R3', 'B3'), [a, b] = g.state.towers, at = (x: number) => cursorAt(g, { x, y: 25 }, null, { laying: null, swapping: a.id });
    expect([at(b.x), at(a.x), at(20)]).toEqual(['swap', 'blocked', 'blocked']);
  });
});

describe('the same seed', () => {
  it('brings the same gems whatever the player does in between', () => {
    const [calm, busy] = [new Game(9), new Game(9)];
    busy.state.rng = 12345;
    expect(placeFive(busy)).toEqual(placeFive(calm));
    for (const g of [calm, busy]) Object.assign(g.state, { wave: 2, phase: 'place', towers: g.state.towers.map((t) => ({ ...t, fresh: false })) });
    busy.state.rng = 99;
    expect(placeFive(busy, 4)).toEqual(placeFive(calm, 4));
  });
  it('spreads types evenly over many rounds', () => {
    const counts = new Map<string, number>();
    for (let seed = 1; seed <= 400; seed++) for (const kind of placeFive(new Game(seed))) counts.set(kind[0], (counts.get(kind[0]) ?? 0) + 1);
    expect(counts.size).toBe(8);
    for (const n of counts.values()) expect(Math.abs(n - 250)).toBeLessThan(65);
  });
});

const finish = (s: GameState, change: Partial<GameState>) => { Object.assign(s, { phase: 'lost', castle: 0, wave: 12, kills: 80 }, change); remember(s); return s; };

describe('the daily game', () => {
  it('has one seed per date, on Normal, and survives a save', () => {
    const g = dailyGame('2026-12-29');
    expect([g.state.seed, g.state.difficulty]).toEqual([dailyGame('2026-12-29').state.seed, 'normal']);
    expect(dailyGame('2026-12-30').state.seed).not.toBe(g.state.seed);
    saveGame(g.state);
    expect(loadGame()?.daily).toBe('2026-12-29');
  });
  it('uses the date where the player is', () => expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
  it('lists tries by day, and says how it went', () => {
    finish(dailyGame('2026-12-29').state, {});
    finish(dailyGame('2026-12-29').state, { wave: 30, kills: 200 });
    finish(dailyGame('2026-12-30').state, {});
    finish(newState(3), {});
    expect([tries('2026-12-29').length, playedDays()]).toEqual([2, ['2026-12-30', '2026-12-29']]);
    expect(dailyLine('2026-12-29', tries('2026-12-29')[1], 2)).toBe('Lapidary daily game, 29 Dec 2026: reached wave 30, 200 kills, try 2');
  });
  it('can be won twice, and only the latest win goes on in endless mode', () => {
    vi.useFakeTimers();
    for (const [i, castle] of [90, 40].entries()) {
      vi.setSystemTime(new Date(2026, 11, 29, 10 + i));
      recordResult(finish(dailyGame('2026-12-29').state, { phase: 'won', wave: 51, castle, kills: 500 + i }));
    }
    const s = dailyGame('2026-12-29').state;
    finish(s, { endless: true, wave: 60, kills: 700 });
    recordEndless(s);
    vi.useRealTimers();
    expect(history().map((g) => [g.castle, g.endless])).toEqual([[90, undefined], [40, 60]]);
    expect(results().map((r) => [r.castle, r.endless]).sort()).toEqual([[40, 60], [90, undefined]]);
    expect(bestEndless(history(), s.seed)).toBeNull();
  });
});

describe('awards', () => {
  it('name what stood out', () => {
    const g = standing('R3', 'B3'), s = g.state;
    Object.assign(s.towers[1], { kills: 31, mvp: 4 });
    Object.assign(s.feats, { strike: { kind: 'R3', wave: 9, amount: 1234 }, luck: { kind: 'P5', wave: 7, chance: 4 }, cleanest: 8 });
    expect(awards(s).map((a) => a.title)).toEqual(['Most kills', 'Best wave', 'Star tower', 'Luckiest gem', 'Tight maze']);
  });
  it('are left out when nobody earned them', () => expect(awards(newState(1))).toEqual([]));
  it('are filled in by a real game, also after loading an older save', () => {
    const { feats, swaps, daily, ...old } = standing('R5', 'D5', 'E5', 'B5').state;
    store.set('lapidary.save', JSON.stringify(old));
    const g = Game.load(loadGame()!), s = g.state;
    placeFive(g, 4);
    g.dispatch({ type: 'keep', id: s.towers.at(-1)!.id });
    g.dispatch({ type: 'startWave' });
    for (let i = 0; i < 20000 && s.phase === 'wave'; i++) g.tick();
    expect(s.feats.strike).toMatchObject({ wave: 1 });
    expect([s.feats.clean, s.swaps, s.daily]).toEqual([s.leaks === 0 ? 1 : 0, 0, null]);
  });
});
