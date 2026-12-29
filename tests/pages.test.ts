import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARMOR_OF, ATTACK_OF, FINAL_COATS, matchOf } from '../src/data/armor';
import { SLATE_KINDS } from '../src/data/slates';
import { TOWERS } from '../src/data/towers';
import type { WildKind } from '../src/data/waves';
import { ADVICE } from '../src/ui/bestiaryPage';
import { attackLine, describeSlate } from '../src/ui/describe';
import { lastDifficulty } from '../src/ui/newGamePage';

describe('attack types in words', () => {
  it('says what an attack is good and bad against', () => {
    expect(attackLine('D1')).toBe('Sharp attack: strong against Hide, Scales, Slime and Royal, weak against Shell and Gilt');
    expect(attackLine('B1')).toBe('Cold attack: strong against Scales, Slime and Wings, weak against Hide, Fur, Shell and Royal');
  });
  it('has nothing to say about a tower that does not attack', () => {
    expect(attackLine('starRuby')).toBe('');
    for (const kind of Object.keys(TOWERS)) expect(attackLine(kind) === '').toBe(TOWERS[kind].damage === 0);
  });
});

it('describes every slate', () => {
  for (const kind of SLATE_KINDS) expect([3, 6, 10].flatMap((power) => describeSlate(kind, power)).every((line) => line.length > 0 && !/NaN|undefined|\.\d{3}/.test(line))).toBe(true);
});

describe('bestiary advice', () => {
  const kinds = Object.keys(ADVICE) as WildKind[];
  it.each(kinds.filter((k) => k !== 'final'))('agrees with the armour of %s', (kind) => {
    const { weakest, weak, firm, firmest } = matchOf(ARMOR_OF[kind])!, { good, poor } = ADVICE[kind];
    // Opal helps its neighbours, so its own attack does not matter.
    for (const g of good.flatMap((a) => a.gems).filter((t) => t !== 'E')) expect([firm, firmest], g).not.toContain(ATTACK_OF[g]);
    for (const g of poor?.gems ?? []) expect([weakest, weak], g).not.toContain(ATTACK_OF[g]);
  });
  it('names one gem for each coat of the last boss, in order', () => {
    expect(ADVICE.final.good.map((a) => ATTACK_OF[a.gems[0]])).toEqual(FINAL_COATS.map((coat) => matchOf(coat)!.weakest));
  });
});

describe('last difficulty', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([['hard', 'hard'], [null, 'normal'], ['constructor', 'normal'], ['', 'normal']])('reads %s as %s', (stored, expected) => {
    vi.stubGlobal('localStorage', { getItem: () => stored });
    expect(lastDifficulty()).toBe(expected);
  });
  it('is Normal when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(lastDifficulty()).toBe('normal');
  });
});
