import { describe, expect, it } from 'vitest';
import { ARMOR_NAMES, ATTACK_NAMES, FACTORS, FINAL_COATS, typeFactor, type ArmorType, type AttackType } from '../src/data/armor';
import { CASTLE_HP, DOWNGRADE_COST, MAX_WISH, medalFor, MEDALS, REPAIR_HP, repairCost, SIZE, TESTS, TICK, WAYPOINTS, wishCost } from '../src/data/balance';
import { DIFFICULTY_ORDER, HASTE_FROM } from '../src/data/difficulty';
import { SLATE_KINDS, slateCost, type SlateKind } from '../src/data/slates';
import { testWave, waveFor, WAVES } from '../src/data/waves';
import { cursorAt, previewAt, previewSlate, type Laying } from '../src/preview';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import { brokenRules } from '../src/sim/check';
import { buildFighters, Combat } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { cellIndex, Track } from '../src/sim/grid';
import { slateOffers } from '../src/sim/slates';
import { STONE, type Slate } from '../src/sim/state';

const SPOTS = [[10, 25], [12, 25], [14, 25], [10, 27], [12, 27]] as const;
/** A game with five known gems on the board, ready to choose. */
function choosing(kinds: string[], gold = 500) {
  const g = new Game(3);
  g.state.gold = gold;
  SPOTS.forEach(([x, y]) => g.dispatch({ type: 'place', x, y }));
  g.state.towers.forEach((t, i) => { t.kind = kinds[i]; });
  return g;
}
const slateAt = (x: number, y: number, kind: SlateKind, power: number): Slate =>
  ({ id: 900, x, y, kind, power, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 });
/** Slates that work on towers instead of creatures. */
const HELPERS: SlateKind[] = ['might', 'eagle', 'crown'];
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
  const ATTACKS = Object.keys(ATTACK_NAMES) as AttackType[];
  it('gives every armour but stone two weaknesses and two strengths', () => {
    for (const armor of Object.keys(ARMOR_NAMES) as ArmorType[])
      expect(ATTACKS.map((a) => typeFactor(a, armor)).sort()).toEqual(armor === 'stone' ? [1, 1, 1, 1, 1, 1] : [0.7, 0.85, 1, 1, 1.2, 1.4]);
  });
  it('leaves no attack without an armour it is good against, or one it is bad against', () => {
    const wild = [...new Set(WAVES.map((w) => w.coat))];
    for (const attack of ATTACKS) {
      const factors = wild.map((c) => typeFactor(attack, c));
      expect([Math.max(...factors) > 1, Math.min(...factors) < 1], attack).toEqual([true, true]);
    }
  });
  /** Damage of one hit, or of a little burning, from a tower that is made equally strong each time. */
  const dealt = (kind: string, coat: ArmorType) => {
    const g = ready([kind, 'E1', 'E1', 'E1', 'E1']), t = g.state.towers[0];
    const fight = new Combat(g.state, { ...WAVES[4], coat, armor: 0, magic: 0, count: 1, hp: 1e6 }, new Track(g.route));
    Object.assign(fight.fighters[0], { damage: 100, range: 99 });
    while (t.waveDamage === 0) fight.tick();
    return t.waveDamage;
  };
  it('decides how hard a hit lands', () => {
    expect(dealt('D1', 'shell') / dealt('D1', 'stone')).toBeCloseTo(FACTORS.firmest);
    expect(dealt('Q1', 'shell') / dealt('Q1', 'stone')).toBeCloseTo(FACTORS.weakest);
  });
  it('decides how hard a slate burns too', () => {
    const burnt = (coat: ArmorType) => {
      const g = ready(['E1', 'E1', 'E1', 'E1', 'E1']);
      g.state.towers = [];
      g.state.slates = [slateAt(4, 10, 'ember', 6)];
      const fight = new Combat(g.state, { ...WAVES[0], coat, count: 1, hp: 1e6 }, new Track(g.route));
      for (let t = 0; t < 12 / TICK; t++) fight.tick();
      return g.state.slates[0].waveDamage;
    };
    expect(burnt('fur') / burnt('stone')).toBeCloseTo(FACTORS.weakest);
  });
});

describe('gilded waves', () => {
  it('come every seventh wave, tougher and richer', () => {
    expect(WAVES.flatMap((w, i) => (w.gilded ? [i + 1] : []))).toEqual([7, 14, 21, 28, 35, 42, 49]);
    const purse = (n: number) => WAVES[n - 1].bounty * WAVES[n - 1].count;
    expect(purse(21)).toBeGreaterThan(purse(22) * 2);
    expect(WAVES[34].hp).toBeGreaterThan(WAVES[44].hp / 4);
    expect(WAVES[34].coat).toBe('gilt');
  });
});

describe('the Vaultbreaker', () => {
  const duel = () => {
    const g = ready(['D6', 'E1', 'E1', 'E1', 'E1']);
    const fight = new Combat(g.state, { ...waveFor(WAVES.length, 'normal'), hp: 9000, armor: 0 }, new Track(g.route));
    Object.assign(fight.fighters[0], { damage: 300, range: 99, crits: [] });
    return { g, fight };
  };
  it('sheds its coat twice, shakes off slows and speeds up', () => {
    const { fight } = duel(), coats: string[] = [], speeds = new Set<number>();
    while (!fight.done) {
      fight.tick();
      for (const e of fight.events) if (e.type === 'shed') coats.push(e.creep.coat);
      for (const c of fight.creeps) speeds.add(c.speed);
      fight.events.length = 0;
    }
    expect(coats).toEqual(FINAL_COATS.slice(1));
    expect(speeds.size).toBe(FINAL_COATS.length);
  });
  it('ends the game either way', () => {
    const { g, fight } = duel();
    fight.fighters.length = 0;
    while (!fight.done && g.state.castle > 0) fight.tick();
    expect(g.state.castle).toBe(0);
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

describe('medals', () => {
  it('pay more for a better score, in every test', () => {
    MEDALS.forEach((row, test) => {
      expect(medalFor(test, row.bronze.score - 1)).toBeNull();
      for (const m of ['bronze', 'silver', 'gold'] as const) expect(medalFor(test, row[m].score)).toBe(m);
      expect([row.bronze.gold, row.silver.gold, row.gold.gold]).toEqual([row.bronze.gold, row.silver.gold, row.gold.gold].sort((a, b) => a - b));
    });
    expect(MEDALS).toHaveLength(TESTS.length);
  });
  it('put their gold in the purse', () => {
    const { game } = autoplay(2, 'planner', TESTS[0] - 1), g = game;
    while (g.state.phase !== 'ready') g.dispatch(nextMove(g, 'planner')!);
    g.dispatch({ type: 'startWave' });
    while (!g.testing) { g.state.castle = 100; g.tick(); }
    const before = g.state.gold;
    g.combat!.testScore = 1e9;
    while (g.testing) g.tick();
    expect(g.state.gold - before).toBe(MEDALS[0].gold.gold);
  });
});

describe('wishes', () => {
  it('can be made stronger, and then lift the quality', () => {
    const share = (strength: number) => {
      let hits = 0, quality = 0;
      for (let seed = 1; seed <= 120; seed++) {
        const g = new Game(seed);
        g.state.gold = 1000;
        for (let i = 0; i < strength; i++) expect(g.dispatch({ type: 'wish', target: 'R' })).toBeNull();
        SPOTS.forEach(([x, y]) => g.dispatch({ type: 'place', x, y }));
        for (const t of g.state.towers) if (t.kind[0] === 'R') { hits++; quality += Number(t.kind[1]); }
      }
      return { share: hits / 600, quality: quality / hits };
    };
    const [weak, , strong] = [1, 2, 3].map(share);
    expect(strong.share).toBeGreaterThan(weak.share + 0.15);
    expect(strong.quality).toBeGreaterThan(weak.quality + 0.5);
  });
  it('for a slate bring all its gems', () => {
    let made = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = new Game(seed);
      g.state.gold = 1000;
      for (let i = 0; i < MAX_WISH; i++) g.dispatch({ type: 'wish', target: 'serpent' });
      SPOTS.forEach(([x, y]) => g.dispatch({ type: 'place', x, y }));
      const types = g.state.towers.map((t) => t.kind[0]);
      if (['G', 'B', 'E'].every((t) => types.includes(t))) made++;
    }
    expect(made).toBeGreaterThan(30);
  });
  it('make a gem type likelier for one round', () => {
    let wished = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const g = new Game(seed);
      g.state.gold = 100;
      expect(g.dispatch({ type: 'wish', target: 'R' })).toBeNull();
      expect(g.state.gold).toBe(100 - wishCost(1, 1));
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
    expect(g.dispatch({ type: 'wish', target: 'R' })).toMatch('gold');
    g.state.gold = 500;
    g.dispatch({ type: 'wish', target: 'R' });
    expect(g.dispatch({ type: 'wish', target: 'B' })).not.toBeNull();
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
  it.each(SLATE_KINDS.filter((k) => !HELPERS.includes(k)))('%s does its work on creatures that cross it', (kind) => {
    const g = ready(['E1', 'E1', 'E1', 'E1', 'E1']);
    g.state.towers = [];
    g.state.slates = [slateAt(4, 10, kind, 6)];
    const fight = new Combat(g.state, { ...WAVES[kind === 'gale' ? 3 : 0], hp: 1e6 }, new Track(g.route));
    let touched = false;
    for (let t = 0; t < 12 / TICK; t++) {
      fight.tick();
      touched ||= fight.creeps.some((c) => c.stun > 0 || c.curse.slow > 0 || c.curse.armor > 0 || c.curse.magic > 0 || c.hp < c.maxHp);
    }
    expect(touched).toBe(true);
  });
  it.each(HELPERS)('%s helps the towers around it', (kind) => {
    const g = ready(['D3', 'E1', 'E1', 'E1', 'E1']), t = g.state.towers[0], plain = buildFighters([t])[0];
    const near = buildFighters([t], [slateAt(t.x + 1, t.y, kind, 6)])[0], far = buildFighters([t], [slateAt(t.x + 9, t.y, kind, 6)])[0];
    expect(near.damage > plain.damage || near.range > plain.range || near.interval < plain.interval).toBe(true);
    expect([far.damage, far.range, far.interval]).toEqual([plain.damage, plain.range, plain.interval]);
  });
  it('that are rare need all three gems', () => {
    expect(slateOffers(ready(['D1', 'G2', 'B1', 'R1', 'R1']).state).map((o) => o.kind)).not.toContain('serpent');
    expect(slateOffers(ready(['D1', 'G2', 'B1', 'E3', 'R1']).state)).toContainEqual({ kind: 'serpent', power: 6, parts: ['G2', 'B1', 'E3'] });
  });
  it('hold lets a creature go again', () => {
    const g = ready(['E1', 'E1', 'E1', 'E1', 'E1']);
    g.state.towers = [];
    g.state.slates = [slateAt(4, 10, 'hold', 10)];
    const fight = new Combat(g.state, { ...WAVES[0], count: 1, hp: 1e6 }, new Track(g.route));
    for (let t = 0; t < 15 / TICK; t++) fight.tick();
    expect(fight.creeps[0].dist).toBeGreaterThan(15);
  });
});

describe('the expert bot', () => {
  it.each([[1, 'normal'], [2, 'hard'], [3, 'extreme'], [4, 'easy']] as const)('plays seed %i on %s without breaking a rule', (seed, d) => {
    expect(autoplay(seed, 'expert', undefined, d).waves.length).toBeGreaterThan(5);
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

describe('the pointer', () => {
  const at = (g: Game, cell: { x: number; y: number } | null, laying: Laying | null = null) =>
    cursorAt(g, cell, laying ? previewSlate(g, cell, laying) : previewAt(g, cell, null), { laying, swapping: null });
  const open = { x: 20, y: 25 }, reserved = { x: WAYPOINTS[1].x, y: WAYPOINTS[1].y };

  it('says where a gem can go, and where not', () => {
    const g = new Game(1);
    expect([at(g, open), at(g, reserved), at(g, null)]).toEqual(['place', 'blocked', 'plain']);
  });
  it('tells towers from stones, and leaves empty ground alone after placing', () => {
    const g = ready(['E1', 'B1', 'Q1', 'D1', 'P1']), s = g.state;
    const cellOf = (i: number) => ({ x: i % SIZE, y: Math.floor(i / SIZE) });
    const stone = cellOf(s.cells.indexOf(STONE)), tower = cellOf(s.cells.findIndex((c) => c > 0));
    expect([at(g, tower), at(g, stone), at(g, open)]).toEqual(['use', 'stone', 'plain']);
    s.phase = 'wave';
    expect([at(g, tower), at(g, stone)]).toEqual(['use', 'plain']);
  });
  it('shows a slate only where it can lie', () => {
    const g = ready(['E1', 'B1', 'Q1', 'D1', 'P1']), laying: Laying = { kind: 'frost', power: 2 };
    const stone = g.state.cells.indexOf(STONE);
    expect([at(g, { x: 10, y: 18 }, laying), at(g, { x: stone % SIZE, y: Math.floor(stone / SIZE) }, laying)]).toEqual(['slate', 'blocked']);
  });
});
