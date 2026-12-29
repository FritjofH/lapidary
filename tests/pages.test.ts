import { afterEach, describe, expect, it, vi } from 'vitest';
import { ATTACK_OF, matchOf } from '../src/data/armor';
import { SLATE_KINDS } from '../src/data/slates';
import { TOWERS } from '../src/data/towers';
import type { WildKind } from '../src/data/waves';
import { ADVICE } from '../src/ui/bestiaryPage';
import { attackLine, describeSlate } from '../src/ui/describe';
import { lastDifficulty } from '../src/ui/newGamePage';

describe('attack types in words', () => {
  it('says what an attack is good and bad against', () => {
    expect(attackLine('D1')).toBe('Sharp attack: strong against Hide and Wings, weak against Shell');
    expect(attackLine('B1')).toBe('Cold attack: strong against Scales, weak against Hide and Slime');
  });
  it('has nothing to say about a tower that does not attack', () => {
    expect(attackLine('starRuby')).toBe('');
    for (const kind of Object.keys(TOWERS)) expect(attackLine(kind) === '').toBe(TOWERS[kind].damage === 0);
  });
});

it('describes every slate', () => {
  for (const kind of SLATE_KINDS) expect(describeSlate(kind, 6).every((line) => line.length > 0 && !/NaN|undefined|\.\d{3}/.test(line))).toBe(true);
});

describe('bestiary advice', () => {
  it.each(Object.keys(ADVICE) as WildKind[])('agrees with the armour of %s', (kind) => {
    const { weak, resists } = matchOf(kind), { good, poor } = ADVICE[kind];
    // Opal helps its neighbours, so its own attack does not matter.
    for (const g of good.flatMap((a) => a.gems).filter((t) => t !== 'E')) expect(ATTACK_OF[g], g).not.toBe(resists);
    for (const g of poor?.gems ?? []) expect(ATTACK_OF[g], g).not.toBe(weak);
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
