import { describe, expect, it } from 'vitest';
import { GEMS_PER_ROUND, MAX_MVP, ODDS } from '../src/data/balance';
import { RECIPES, TOWERS } from '../src/data/towers';
import { WAVES } from '../src/data/waves';
import { cellIndex } from '../src/sim/grid';
import { Game } from '../src/sim/game';
import { recipesFor } from '../src/sim/recipes';

const SPOTS: [number, number][] = [[10, 10], [11, 10], [12, 10], [13, 10], [14, 10]];

function placeFive(g: Game, row = 10) {
  for (const [x] of SPOTS) expect(g.dispatch({ type: 'place', x, y: row })).toBeNull();
}
/** Replace the kinds of this round's gems, to set up a known hand. */
function rig(g: Game, kinds: string[]) {
  g.state.towers.filter((t) => t.fresh).forEach((t, i) => (t.kind = kinds[i]));
}
function runWave(g: Game) {
  expect(g.dispatch({ type: 'startWave' })).toBeNull();
  for (let i = 0; i < 30 * 600 && g.state.phase === 'wave'; i++) g.tick();
  expect(g.state.phase).not.toBe('wave');
}

describe('data', () => {
  it('has odds that sum to 100 at every level', () => {
    for (const row of ODDS) expect(row.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('has recipes that only name known towers, and reach every special tower', () => {
    for (const r of RECIPES) for (const k of [r.out, ...r.in]) expect(TOWERS[k], k).toBeDefined();
    const reachable = new Set(Object.values(TOWERS).filter((t) => t.gem).map((t) => t.id));
    for (let grew = true; grew; ) {
      grew = false;
      for (const r of RECIPES)
        if (!reachable.has(r.out) && r.in.every((k) => reachable.has(k))) { reachable.add(r.out); grew = true; }
    }
    expect(Object.keys(TOWERS).filter((k) => !reachable.has(k))).toEqual([]);
  });
  it('has 50 waves with a boss on every tenth, and then the last boss', () => {
    expect(WAVES).toHaveLength(51);
    expect(WAVES[50].kind).toBe('final');
    WAVES.forEach((w, i) => expect(w.kind === 'boss').toBe((i + 1) % 10 === 0));
  });
});

describe('round', () => {
  it('needs all five gems before a choice', () => {
    const g = new Game(1);
    g.dispatch({ type: 'place', x: 10, y: 10 });
    expect(g.dispatch({ type: 'keep', id: g.state.towers[0].id })).not.toBeNull();
    expect(g.dispatch({ type: 'startWave' })).not.toBeNull();
  });
  it('keeps one gem and turns the other four to stone', () => {
    const g = new Game(1);
    placeFive(g);
    expect(g.dispatch({ type: 'place', x: 20, y: 10 })).not.toBeNull();
    const id = g.state.towers[2].id;
    expect(g.dispatch({ type: 'keep', id })).toBeNull();
    expect(g.state.towers.map((t) => t.id)).toEqual([id]);
    expect(g.state.cells.filter((c) => c === -1)).toHaveLength(GEMS_PER_ROUND[0] - 1);
    expect(g.state.phase).toBe('ready');
  });
  it('merges two identical gems one step up and four two steps up', () => {
    const two = new Game(1);
    placeFive(two);
    rig(two, ['B1', 'B1', 'D1', 'R1', 'Y1']);
    expect(two.dispatch({ type: 'merge', id: two.state.towers[0].id, count: 4 })).not.toBeNull();
    expect(two.dispatch({ type: 'merge', id: two.state.towers[0].id, count: 2 })).toBeNull();
    expect(two.state.towers.map((t) => t.kind)).toEqual(['B2']);

    const four = new Game(1);
    placeFive(four);
    rig(four, ['B1', 'B1', 'B1', 'B1', 'Y1']);
    expect(four.dispatch({ type: 'merge', id: four.state.towers[1].id, count: 4 })).toBeNull();
    expect(four.state.towers.map((t) => t.kind)).toEqual(['B3']);
  });
  it('removes stones between waves only', () => {
    const g = new Game(1);
    placeFive(g);
    g.dispatch({ type: 'keep', id: g.state.towers[0].id });
    expect(g.dispatch({ type: 'removeStone', x: 11, y: 10 })).toBeNull();
    expect(g.state.cells[cellIndex(11, 10)]).toBe(0);
    g.dispatch({ type: 'startWave' });
    expect(g.dispatch({ type: 'removeStone', x: 12, y: 10 })).not.toBeNull();
  });
});

describe('recipes', () => {
  const silver = RECIPES.findIndex((r) => r.out === 'silver');

  it('builds a special tower from the gems of one round', () => {
    const g = new Game(1);
    placeFive(g);
    rig(g, ['B1', 'Y1', 'D1', 'R1', 'R2']);
    const id = g.state.towers[0].id;
    expect(recipesFor(g.state, id)).toContain(silver);
    expect(g.dispatch({ type: 'combine', id, recipe: silver })).toBeNull();
    expect(g.state.towers.map((t) => t.kind)).toEqual(['silver']);
    expect(g.state.cells.filter((c) => c === -1)).toHaveLength(4);
    expect(g.state.phase).toBe('ready');
  });
  it('builds from kept gems, and leaves the round untouched', () => {
    const g = new Game(1);
    ['B1', 'Y1', 'D1'].forEach((k, i) => {
      placeFive(g, 24 + i * 2);
      rig(g, [k, 'R1', 'R1', 'R1', 'R1']);
      g.dispatch({ type: 'keep', id: g.state.towers.find((t) => t.fresh)!.id });
      if (i < 2) runWave(g);
    });
    const id = g.state.towers[0].id;
    expect(g.dispatch({ type: 'combine', id, recipe: silver })).toBeNull();
    expect(g.state.towers.map((t) => t.kind)).toEqual(['silver']);
    expect(g.state.towers[0].id).toBe(id);
  });
  it('does not mix kept gems with this round', () => {
    const g = new Game(1);
    placeFive(g, 24);
    rig(g, ['B1', 'R1', 'R1', 'R1', 'R1']);
    g.dispatch({ type: 'keep', id: g.state.towers[0].id });
    runWave(g);
    placeFive(g, 26);
    rig(g, ['Y1', 'D1', 'R1', 'R1', 'R1']);
    for (const t of g.state.towers) expect(recipesFor(g.state, t.id)).not.toContain(silver);
  });
});

describe('waves', () => {
  it('gives the MVP a stack, capped', () => {
    const g = new Game(3);
    placeFive(g, 17);
    rig(g, ['D5', 'R1', 'R1', 'R1', 'R1']);
    g.dispatch({ type: 'keep', id: g.state.towers[0].id });
    g.state.towers[0].mvp = MAX_MVP - 1;
    runWave(g);
    expect(g.state.towers[0].mvp).toBe(MAX_MVP);
  });
  it('charges the castle for leaks and ends the game at zero', () => {
    const g = new Game(3);
    placeFive(g, 34);
    g.dispatch({ type: 'keep', id: g.state.towers[0].id });
    g.state.castle = 1;
    g.state.towers[0].kind = 'E1';
    g.state.wave = 8;
    runWave(g);
    expect(g.state.phase).toBe('lost');
  });
  it('spends gold on better odds', () => {
    const g = new Game(3);
    g.state.gold = 0;
    expect(g.dispatch({ type: 'upgradeOdds' })).not.toBeNull();
    g.state.gold = 1e6;
    expect(g.dispatch({ type: 'upgradeOdds' })).toBeNull();
    expect(g.state.level).toBe(2);
  });
});

describe('MVP stacks', () => {
  it('raise poison as well as plain damage', () => {
    const poisonDealt = (mvp: number) => {
      const g = new Game(3);
      placeFive(g, 17);
      rig(g, ['G6', 'R1', 'R1', 'R1', 'R1']);
      g.dispatch({ type: 'keep', id: g.state.towers[0].id });
      g.state.towers[0].mvp = mvp;
      g.state.wave = 30;
      g.dispatch({ type: 'startWave' });
      g.combat!.fighters[0].damage = 0;
      while (g.state.phase === 'wave') g.tick();
      return g.state.towers[0].totalDamage;
    };
    expect(poisonDealt(10) / poisonDealt(0)).toBeCloseTo(2, 5);
  });
});

describe('determinism', () => {
  const play = (g: Game, rounds: number) => {
    for (let r = 0; r < rounds; r++) {
      placeFive(g, 22 + g.state.wave * 2);
      g.dispatch({ type: 'keep', id: g.state.towers.find((t) => t.fresh)!.id });
      runWave(g);
    }
    return JSON.stringify(g.state);
  };
  it('replays the same from the same seed and commands', () => {
    expect(play(new Game(42), 3)).toBe(play(new Game(42), 3));
    expect(play(new Game(42), 3)).not.toBe(play(new Game(43), 3));
  });
  it('continues the same after a save and load', () => {
    const a = new Game(7);
    play(a, 2);
    const b = Game.load(JSON.parse(JSON.stringify(a.state)));
    expect(play(b, 1)).toBe(play(a, 1));
  });
});
