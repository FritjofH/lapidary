import { beforeEach, describe, expect, it } from 'vitest';
import { LEVEL_COST, SIZE } from '../src/data/balance';
import { RELIC_IDS, RELICS, ROUGH_FROM, type RelicId } from '../src/data/relics';
import { GEM_TYPES, TOWERS } from '../src/data/towers';
import { autoplayOn } from '../src/sim/autoplay';
import { nextMazeCell } from '../src/sim/bot';
import { brokenRules } from '../src/sim/check';
import { buildFighters } from '../src/sim/combat';
import { readCommand } from '../src/sim/command';
import { Game } from '../src/sim/game';
import { boardOf } from '../src/sim/makeBoard';
import { extraIn, lostGems, offerAfter, perksOf, slatePrice, vaultOf, waveIn } from '../src/sim/relics';
import { canHope, levelCost, mergeResult } from '../src/sim/round';
import { gemsPerRound } from '../src/sim/seats';
import type { Tower } from '../src/sim/state';

const NUMBER = 1234;
let game: Game;
const start = (...relics: RelicId[]) => { game = Game.expedition(9, 'normal', NUMBER); game.state.expedition!.relics = relics; return game.state; };
const placeAll = () => { while (game.state.phase === 'place') expect(game.dispatch({ type: 'place', ...nextMazeCell(game.state.cells, [], boardOf(game.state)) })).toBeNull(); };
const tower = (x: number, y: number, more: Partial<Tower> = {}): Tower =>
  ({ id: y * SIZE + x + 1, x, y, kind: 'R3', fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0, ...more });
const fighter = (towers: Tower[], ...relics: RelicId[]) => buildFighters(towers, [], perksOf(start(...relics)))[0];
/** How many times as much something is with a relic. */
const ratio = (id: RelicId, of: (f: ReturnType<typeof fighter>) => number, towers = [tower(5, 5), tower(6, 5)]) => of(fighter(towers, id)) / of(fighter(towers));
const waves = (id: RelicId, n: number) => { const plain = waveIn(start(), n, 1), now = waveIn(start(id), n, 1); return { hp: now.hp / plain.hp, speed: now.speed / plain.speed, gold: now.bounty / plain.bounty }; };

beforeEach(() => { start(); });

describe('Choosing a relic', () => {
  it('offers three after waves 10, 20, 30 and 40, none twice', () => {
    const s = start('glass', 'oath');
    expect(Array.from({ length: 51 }, (_, i) => i + 1).filter((n) => offerAfter(s, n) !== null)).toEqual([10, 20, 30, 40]);
    for (let seed = 0; seed < 300; seed++) {
      const offer = offerAfter({ ...s, seed }, 20)!;
      expect(new Set(offer).size).toBe(3);
      expect(offer).not.toContain('glass');
      expect(offer).not.toContain('oath');
    }
  });

  it('never comes in another game', () => expect(offerAfter(Game.begin(9, 'normal').state, 10)).toBeNull());

  it('brings every relic now and then', () => {
    const s = { ...start(), level: ROUGH_FROM }, seen = new Set(Array.from({ length: 200 }, (_, seed) => offerAfter({ ...s, seed }, 10)!).flat());
    expect(seen).toEqual(new Set(RELIC_IDS));
  });

  it('comes before the next gem, and only once', () => {
    const s = start(), at = nextMazeCell(s.cells, [], boardOf(s));
    s.expedition!.offer = ['glass', 'oath', 'vein'];
    expect(game.dispatch({ type: 'place', ...at })).toBe('Choose a relic first.');
    expect(game.dispatch({ type: 'wish', target: 'R' })).not.toBeNull();
    expect(game.dispatch({ type: 'relic', relic: 'mason' })).toBe('That relic is not on offer.');
    expect(game.dispatch({ type: 'relic', relic: 'oath' })).toBeNull();
    expect(s.expedition).toEqual({ board: NUMBER, relics: ['oath'], offer: null });
    expect(game.dispatch({ type: 'relic', relic: 'glass' })).toBe('There is no relic to choose.');
    expect(game.dispatch({ type: 'place', ...at })).toBeNull();
  });

  it('comes by itself in a whole game', () => {
    const { game: end, wave } = autoplayOn(Game.expedition(3, 'easy', NUMBER), 'expert', 22);
    expect(wave).toBeGreaterThan(20);
    expect(end.state.expedition!.relics).toHaveLength(2);
  });

  it('is a move that the relay can read', () => {
    expect(readCommand({ type: 'relic', relic: 'glass' })).toEqual({ type: 'relic', relic: 'glass' });
    for (const relic of ['constructor', '', 3, null]) expect(readCommand({ type: 'relic', relic })).toBeNull();
  });
});

describe('Relics', () => {
  it('each say what they give and what they cost', () => {
    for (const r of Object.values(RELICS)) expect([r.name, r.gives, r.costs].every((t) => t.length > 3 && !/undefined|NaN/.test(t))).toBe(true);
  });

  it('Sixth Finger: six gems, no merging', () => {
    const s = start('finger');
    expect(gemsPerRound(s)).toBe(6);
    placeAll();
    s.towers.forEach((t) => { t.kind = 'R1'; });
    expect(s.towers).toHaveLength(6);
    expect(mergeResult(s, s.towers[0], 2)).toBeNull();
    expect(game.dispatch({ type: 'merge', id: s.towers[0].id, count: 4 })).not.toBeNull();
    expect(brokenRules(game)).toEqual([]);
  });

  it('Narrow Vein: two types never come again, and cannot be wished for', () => {
    const lost = lostGems(start('vein')), seen = new Set<string>();
    expect(lost).toHaveLength(2);
    for (let wave = 1; wave < 60; wave++) {
      start('vein').wave = wave;
      placeAll();
      game.state.towers.forEach((t) => seen.add(TOWERS[t.kind].gem!.type));
    }
    expect(seen).toEqual(new Set(GEM_TYPES.filter((g) => !lost.includes(g))));
    const s = start('vein');
    s.gold = 1000;
    expect(canHope(s, lost[0])).toBe(false);
    expect(game.dispatch({ type: 'wish', target: lost[0] })).toBe('Those gems never come again.');
  });

  it('Glass Vault: more damage, half a vault', () => {
    expect(ratio('glass', (f) => f.damage)).toBeCloseTo(RELICS.glass.perks.hits!);
    expect(ratio('glass', (f) => f.magic)).toBeCloseTo(RELICS.glass.perks.magic!);
    const s = start();
    s.expedition!.offer = ['glass'];
    game.dispatch({ type: 'relic', relic: 'glass' });
    expect([s.castle, vaultOf(s)]).toEqual([50, 50]);
    s.gold = 1000;
    expect(game.dispatch({ type: 'repair' })).toBe('The vault is whole.');
    expect(brokenRules(game)).toEqual([]);
  });

  it('Hunter’s Oath: kills count twice, no more MVP', () => {
    const hunter = [tower(5, 5, { kills: 50, mvp: 2 })];
    expect(fighter(hunter, 'oath').boost - fighter(hunter).boost).toBeCloseTo(0.5);
    for (const relics of [[], ['oath']] as RelicId[][]) {
      start(...relics);
      const end = autoplayOn(game, 'planner', 5).game.state;
      expect(end.towers.some((t) => t.mvp > 0)).toBe(relics.length === 0);
    }
  });

  it('Long Sight: further and slower', () => {
    expect(fighter([tower(5, 5)], 'sight').range - fighter([tower(5, 5)]).range).toBeCloseTo(RELICS.sight.perks.range!);
    expect(ratio('sight', (f) => f.interval)).toBeCloseTo(1 / RELICS.sight.perks.haste!);
  });

  it('Blood Money: more gold, more health', () => {
    const { hp, gold } = waves('blood', 30);
    expect(gold).toBeGreaterThan(1.3);
    expect(hp).toBeCloseTo(RELICS.blood.perks.health!, 2);
  });

  it('Clipped Wings: weak wasps, fast walkers', () => {
    const wasps = waves('wings', 14), spiders = waves('wings', 11);
    expect(wasps.hp).toBeCloseTo(RELICS.wings.perks.wings!, 2);
    expect(wasps.speed).toBe(1);
    expect(spiders.hp).toBe(1);
    expect(spiders.speed).toBeCloseTo(RELICS.wings.perks.ground!);
  });

  it('Hermit Stones: strong alone, weaker in a crowd', () => {
    expect(ratio('hermit', (f) => f.damage, [tower(5, 5), tower(9, 5)])).toBeCloseTo(1 + RELICS.hermit.perks.lone!);
    expect(ratio('hermit', (f) => f.damage, [tower(5, 5), tower(8, 5)])).toBeCloseTo(RELICS.hermit.perks.crowd!);
  });

  it('Rough Cut: better gems, fixed odds, and never when the odds are at their best', () => {
    const s = start('rough');
    placeAll();
    expect(s.towers.map((t) => TOWERS[t.kind].gem!.quality)).toEqual([2, 2, 2, 2, 2]);
    s.gold = 1e6;
    expect(levelCost(s)).toBeNull();
    expect(game.dispatch({ type: 'upgradeOdds' })).not.toBeNull();
    const top = start();
    top.level = LEVEL_COST.length + 1;
    for (let seed = 0; seed < 100; seed++) for (const level of [top.level, ROUGH_FROM - 1]) expect(offerAfter({ ...top, level, seed }, 10)).not.toContain('rough');
  });

  it('Alchemist’s Pact: stronger magic, weaker hits', () => {
    expect(ratio('pact', (f) => f.magic)).toBeCloseTo(RELICS.pact.perks.magic!);
    expect(ratio('pact', (f) => f.damage)).toBeCloseTo(RELICS.pact.perks.hits!);
  });

  it('Forced March: weaker and faster, in the air too', () => {
    for (const n of [11, 14]) {
      expect(waves('march', n).hp).toBeCloseTo(RELICS.march.perks.health!, 2);
      expect(waves('march', n).speed).toBeCloseTo(RELICS.march.perks.pace!);
    }
  });

  it('Mason’s Mark: cheap slates, no swaps', () => {
    const plain = slatePrice(start()), s = start('mason');
    expect(slatePrice(s)).toBeLessThan(plain / 2);
    s.gold = 1000;
    expect(game.dispatch({ type: 'swap', id: 1, other: 2 })).toMatch(/relic/);
  });

  it('work together, and never change the colossus', () => {
    const s = start('blood', 'march', 'wings');
    expect(perksOf(s).health).toBeCloseTo(RELICS.blood.perks.health! * RELICS.march.perks.health!);
    expect(extraIn(s, 15, 1)).toEqual(extraIn(start(), 15, 1));
    expect(perksOf(start('finger', 'rough'))).toMatchObject({ merge: false, odds: false, gems: 1, quality: 1 });
  });
});
