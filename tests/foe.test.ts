import { expect, describe, it } from 'vitest';
import { TESTS } from '../src/data/balance';
import { testWave } from '../src/data/waves';
import { conditionsOf, foeAt, foeName } from '../src/foe';
import { armorNow, buildFighters, Combat, magicNow, speedNow, type Creep } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { Track } from '../src/sim/grid';
import type { Tower } from '../src/sim/state';

function creep(change: Partial<Creep> = {}): Creep {
  const game = new Game(1), combat = new Combat(game.state, { ...testWave(TESTS[0]), kind: 'normal', coat: 'hide', armor: 4, magic: 0.2, speed: 2 }, new Track(game.route));
  while (combat.creeps.length === 0) combat.tick();
  return Object.assign(combat.creeps[0], change);
}
const by = buildFighters([{ id: 1, kind: 'G1', x: 1, y: 1, mvp: 0, kills: 0 } as Tower])[0];
const named = (c: Creep) => conditionsOf(c).map((o) => o.name);

describe('what holds a creature back', () => {
  it('is nothing at first', () => expect(conditionsOf(creep())).toEqual([]));
  it('names a slow with the time it has left', () => {
    const c = creep({ slow: { value: 0.3, left: 1.5 } });
    expect(conditionsOf(c)).toEqual([{ name: 'Slowed', effect: '30% slower', left: 1.5 }]);
    expect(speedNow(c)).toBeCloseTo(1.4);
  });
  it('has no time for a slow that lasts as long as the tower is near', () => {
    expect(conditionsOf(creep({ slow: { value: 0.2, left: 1 }, curse: { slow: 0.4, armor: 0, magic: 0 } }))).toEqual([{ name: 'Slowed', effect: '40% slower', left: null }]);
  });
  it('shows the half that a tyrant feels', () => {
    const c = creep({ kind: 'boss', slow: { value: 0.4, left: 1 } });
    expect(speedNow(c)).toBeGreaterThan(2 * 0.6);
  });
  it('stands still when stunned', () => {
    const c = creep({ stun: 0.4 });
    expect(speedNow(c)).toBe(0);
    expect(named(c)).toEqual(['Stunned']);
  });
  it('tells what poison really does', () => {
    const c = creep({ poison: { value: 50, left: 2, by } }), before = c.hp;
    const { effect } = conditionsOf(c)[0];
    expect(effect).toMatch(/^\d+ damage a second$/);
    expect(Number.parseInt(effect)).toBeGreaterThan(0);
    expect(c.hp).toBe(before);
  });
  it('adds up lost armour and magic resistance', () => {
    const c = creep({ shred: { value: 3, left: 2 }, curse: { slow: 0, armor: 5, magic: 0.1 } });
    expect(armorNow(c)).toBe(-4);
    expect(magicNow(c)).toBeCloseTo(0.1);
    expect(conditionsOf(c)).toEqual([{ name: 'Armour broken', effect: '3 less armour', left: 2 }, { name: 'Cursed', effect: '5 less armour, 10% less magic resist', left: null }]);
  });
});

it('calls one creature by its own name', () => {
  expect([creep(), creep({ kind: 'warded', gilded: true }), creep({ kind: 'packrat' })].map(foeName)).toEqual(['Spider', 'Gilded rune frog', 'The Packrat']);
});

describe('clicking a creature', () => {
  const a = creep(), b = creep(), spots = [{ creep: a, x: 100, y: 100, radius: 12 }, { creep: b, x: 118, y: 100, radius: 12 }];
  it('takes the nearest', () => {
    expect(foeAt(spots, { x: 103, y: 100 }, false)).toBe(a);
    expect(foeAt(spots, { x: 115, y: 100 }, false)).toBe(b);
    expect(foeAt(spots, { x: 200, y: 100 }, false)).toBeNull();
  });
  it('forgives a near miss, but not where a tower stands', () => {
    expect(foeAt(spots, { x: 80, y: 100 }, false)).toBe(a);
    expect(foeAt(spots, { x: 80, y: 100 }, true)).toBeNull();
    expect(foeAt(spots, { x: 95, y: 100 }, true)).toBe(a);
  });
});
