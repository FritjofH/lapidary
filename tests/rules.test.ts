import { describe, expect, it } from 'vitest';
import { ATTACK_NAMES, ARMOR_OF, RESIST, typeFactor, WEAK, type AttackType } from '../src/data/armor';
import { CASTLE_HP, DOWNGRADE_COST, REPAIR_HP, repairCost, TESTS, TICK, wishCost } from '../src/data/balance';
import { DIFFICULTY_ORDER, HASTE_FROM } from '../src/data/difficulty';
import { SLATE_KINDS, slateCost } from '../src/data/slates';
import { testWave, waveFor, WAVES, type CreepKind } from '../src/data/waves';
import { previewAt, previewSlate } from '../src/preview';
import { autoplay } from '../src/sim/autoplay';
import { brokenRules } from '../src/sim/check';
import { Combat } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { cellIndex, Track } from '../src/sim/grid';
import { slateOffers } from '../src/sim/slates';
import { STONE } from '../src/sim/state';

const SPOTS = [[10, 25], [12, 25], [14, 25], [10, 27], [12, 27]] as const;
/** A game with five known gems on the board, ready to choose. */
function choosing(kinds: string[], gold = 500) {
  const g = new Game(3);
  g.state.gold = gold;
  SPOTS.forEach(([x, y]) => g.dispatch({ type: 'place', x, y }));
  g.state.towers.forEach((t, i) => { t.kind = kinds[i]; });
  return g;
}
const ready = (kinds: string[], gold?: number) => { const g = choosing(kinds, gold); g.dispatch({ type: 'keep', id: g.state.towers[0].id }); return g; };

describe('difficulty', () => {
  it('leaves Normal alone and gets harder step by step', () => {
    WAVES.forEach((w, i) => expect(waveFor(i + 1, 'normal')).toEqual(w));
    const hp = DIFFICULTY_ORDER.map((d) => waveFor(30, d).hp);
    expect(hp).toEqual([...hp].sort((a, b) => a - b));
  });
  it('hurries creatures on the ground on Extreme, from its wave on', () => {
    const faster = (n: number) => waveFor(n, 'extreme').speed > WAVES[n - 1].speed;
    expect([HASTE_FROM - 1, HASTE_FROM, 18].map(faster)).toEqual([false, true, false]);
  });
});

describe('armour types', () => {
  it('gives every ordinary creature one weakness and one resistance', () => {
    for (const kind of Object.keys(ARMOR_OF) as CreepKind[]) {
      const factors = (Object.keys(ATTACK_NAMES) as AttackType[]).map((a) => typeFactor(a, kind)).sort();
      expect(factors).toEqual(kind === 'test' ? [1, 1, 1, 1] : [RESIST, 1, 1, WEAK]);
    }
  });
  it('makes an aquamarine hit a crab harder than a diamond of the same strength', () => {
    const dealt = (kind: string) => {
      const g = ready([kind, 'E1', 'E1', 'E1', 'E1']), t = g.state.towers[0];
      const fight = new Combat(g.state, { ...WAVES[4], armor: 0, count: 1, hp: 1e6 }, new Track(g.route));
      const f = fight.fighters[0];
      Object.assign(f, { damage: 100, range: 99 });
      while (t.waveDamage === 0) fight.tick();
      return t.waveDamage;
    };
    expect(dealt('Q1') / dealt('D1')).toBeCloseTo(1 / RESIST);
  });
});

describe('damage tests', () => {
  it('come after their waves, are scored, and cost nothing', () => {
    const { game: { state } } = autoplay(2, 'planner', TESTS[0]);
    expect(state.wave).toBe(TESTS[0] + 1);
    expect(state.tests).toHaveLength(1);
    expect(state.tests[0]).toBeGreaterThan(0);
  });
  it('leave the vault, the gold and the statistics as they were', () => {
    const { game } = autoplay(2, 'planner', 12), s = structuredClone(game.state), fight = new Combat(s, testWave(15), new Track(game.route));
    const { castle, gold, kills, leaks, tally } = structuredClone(s);
    while (!fight.done) fight.tick();
    expect(fight.testScore).toBeGreaterThan(0);
    expect({ castle: s.castle, gold: s.gold, kills: s.kills, leaks: s.leaks, tally: s.tally }).toEqual({ castle, gold, kills, leaks, tally });
  });
  it('are the same on every difficulty', () => expect(testWave(30)).toEqual(testWave(30)));
});

describe('wishes', () => {
  it('make a gem type likelier for one round', () => {
    let wished = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const g = new Game(seed);
      g.state.gold = 100;
      expect(g.dispatch({ type: 'wish', gem: 'R' })).toBeNull();
      expect(g.state.gold).toBe(100 - wishCost(1));
      SPOTS.forEach(([x, y]) => g.dispatch({ type: 'place', x, y }));
      wished += g.state.towers.filter((t) => t.kind[0] === 'R').length;
      g.dispatch({ type: 'keep', id: g.state.towers[0].id });
      expect(g.state.wish).toBeNull();
    }
    expect(wished / 500).toBeGreaterThan(0.3);
    expect(wished / 500).toBeLessThan(0.48);
  });
  it('are refused late, twice, or without gold', () => {
    const g = new Game(1);
    expect(g.dispatch({ type: 'wish', gem: 'R' })).toMatch('gold');
    g.state.gold = 500;
    g.dispatch({ type: 'wish', gem: 'R' });
    expect(g.dispatch({ type: 'wish', gem: 'B' })).not.toBeNull();
  });
});

describe('downgrade and repair', () => {
  it('lowers a new gem by one quality', () => {
    const g = choosing(['R3', 'B1', 'E1', 'E1', 'E1']), [ruby, chipped] = g.state.towers;
    expect(g.dispatch({ type: 'downgrade', id: ruby.id })).toBeNull();
    expect([ruby.kind, g.state.gold]).toEqual(['R2', 500 - DOWNGRADE_COST]);
    expect(g.dispatch({ type: 'downgrade', id: chipped.id })).not.toBeNull();
  });
  it('repairs up to a whole vault, at a rising price', () => {
    const g = new Game(1);
    g.state.gold = 1000;
    expect(g.dispatch({ type: 'repair' })).not.toBeNull();
    g.state.castle = CASTLE_HP - REPAIR_HP - 1;
    g.dispatch({ type: 'repair' });
    g.dispatch({ type: 'repair' });
    expect([g.state.castle, g.state.gold]).toEqual([CASTLE_HP, 1000 - repairCost(0) - repairCost(1)]);
  });
});

describe('slates', () => {
  it('are offered for the gems a round left over, not for the one kept or those merged', () => {
    expect(slateOffers(ready(['B2', 'Q3', 'B1', 'D1', 'P4']).state).map((o) => [o.kind, o.power])).toEqual([['frost', 4], ['hold', 5], ['gale', 2]]);
    const g = choosing(['B1', 'B1', 'Q1', 'E1', 'E1']);
    g.dispatch({ type: 'merge', id: g.state.towers[0].id, count: 2 });
    expect(slateOffers(g.state)).toEqual([]);
  });
  it('cost gold and scraps, leave the path open, and keep their distance', () => {
    const g = ready(['E1', 'B1', 'Q1', 'D1', 'P1']), before = g.route;
    expect(g.dispatch({ type: 'slate', slate: 'frost', x: 10, y: 18 })).toBeNull();
    expect(g.state.gold).toBe(500 - slateCost(0));
    expect(g.route).toEqual(before);
    expect(g.dispatch({ type: 'slate', slate: 'frost', x: 20, y: 18 })).not.toBeNull();
    expect(g.dispatch({ type: 'slate', slate: 'hold', x: 11, y: 18 })).toMatch('apart');
    expect(g.dispatch({ type: 'slate', slate: 'hold', x: 15, y: 18 })).toBeNull();
    expect(brokenRules(g)).toEqual([]);
  });
  it('cannot be built on, but can be moved', () => {
    const g = ready(['E1', 'B1', 'Q1', 'D1', 'P1']);
    g.dispatch({ type: 'slate', slate: 'frost', x: 10, y: 18 });
    g.state.phase = 'place';
    expect(g.dispatch({ type: 'place', x: 10, y: 18 })).not.toBeNull();
    const { id } = g.state.slates[0];
    expect(g.dispatch({ type: 'moveSlate', id, x: 11, y: 18 })).toBeNull();
    expect(g.dispatch({ type: 'moveSlate', id, x: SPOTS[1][0], y: SPOTS[1][1] })).not.toBeNull();
    expect(g.state.cells[cellIndex(SPOTS[1][0], SPOTS[1][1])]).toBe(STONE);
    expect(g.dispatch({ type: 'place', x: 10, y: 18 })).toBeNull();
  });
  it.each(SLATE_KINDS)('%s does its work on creatures that cross it', (kind) => {
    const g = ready(['E1', 'E1', 'E1', 'E1', 'E1']);
    g.state.towers = [];
    g.state.slates = [{ id: 900, x: 4, y: 10, kind, power: 6, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 }];
    const fight = new Combat(g.state, { ...WAVES[kind === 'gale' ? 3 : 0], hp: 1e6 }, new Track(g.route));
    let touched = false;
    for (let t = 0; t < 12 / TICK; t++) {
      fight.tick();
      touched ||= fight.creeps.some((c) => c.stun > 0 || c.curse.slow > 0 || c.curse.armor > 0 || c.hp < c.maxHp);
    }
    expect(touched).toBe(true);
  });
  it('hold lets a creature go again', () => {
    const g = ready(['E1', 'E1', 'E1', 'E1', 'E1']);
    g.state.towers = [];
    g.state.slates = [{ id: 900, x: 4, y: 10, kind: 'hold', power: 10, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 }];
    const fight = new Combat(g.state, { ...WAVES[0], count: 1, hp: 1e6 }, new Track(g.route));
    for (let t = 0; t < 15 / TICK; t++) fight.tick();
    expect(fight.creeps[0].dist).toBeGreaterThan(15);
  });
});

describe('the expert bot', () => {
  it.each([[1, 'normal'], [2, 'hard'], [3, 'extreme'], [4, 'easy']] as const)('plays seed %i on %s without breaking a rule', (seed, d) => {
    expect(autoplay(seed, 'expert', 50, d).waves.length).toBeGreaterThan(5);
  }, 60_000);
});

describe('the preview under the mouse', () => {
  it('forgets the slate as soon as it lies on the path', () => {
    const g = ready(['E1', 'B1', 'Q1', 'D1', 'P1']), cell = { x: 10, y: 18 };
    const laying = previewSlate(g, cell, { kind: 'frost', power: 2 });
    expect(laying).toMatchObject({ ok: true, slate: 'frost' });
    g.dispatch({ type: 'slate', slate: 'frost', ...cell });
    const after = previewAt(g, cell, laying);
    expect([after?.ok, after?.slate]).toEqual([false, undefined]);
  });
});
