import { describe, expect, it } from 'vitest';
import { TESTS } from '../src/data/balance';
import { DIFFICULTY_ORDER } from '../src/data/difficulty';
import { waveFor, WAVES } from '../src/data/waves';
import { newState } from '../src/sim/state';
import { comingUp, facts, waveName } from '../src/ui/waveInfo';

const value = (n: number, name: string, difficulty: 'normal' | 'extreme' = 'normal') => facts(waveFor(n, difficulty)).find((f) => f.name === name)!;

describe('the panel about a wave', () => {
  it('shows the numbers of the chosen difficulty', () => {
    expect(value(30, 'Health', 'extreme').value).not.toBe(value(30, 'Health').value);
    expect(value(30, 'Health').value).toBe(waveFor(30, 'normal').hp.toLocaleString('en-GB'));
  });
  it('says what a leak costs', () => {
    expect(value(1, 'If it leaks').value).toMatch(/^−\d+ vault$/);
    expect(value(WAVES.length, 'If it leaks').value).toBe('All is lost');
  });
  it('has sensible text for every wave, also in endless mode', () => {
    for (const d of DIFFICULTY_ORDER) for (let n = 1; n <= 80; n++) {
      const text = facts(waveFor(n, d)).map((f) => `${f.value} ${f.note ?? ''}`).join('|');
      expect(text).not.toMatch(/NaN|undefined|\.\d{2}/);
    }
  });
  it('names the next waves, gilded ones and damage tests too', () => {
    const next = comingUp({ ...newState(1), wave: TESTS[0] - 2 });
    expect(next.map((c) => [c.n, c.then?.kind ?? null])).toEqual([[14, null], [15, 'test'], [16, null], [17, null], [18, null]]);
    expect(waveName(next[0].wave)).toMatch(/^Gilded /);
    expect(comingUp({ ...newState(1), wave: WAVES.length })).toHaveLength(5);
  });
});
