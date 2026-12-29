import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIFFICULTY_ORDER } from '../src/data/difficulty';
import { autoplay } from '../src/sim/autoplay';
import { hypot, power } from '../src/sim/exact';
import { fingerprint } from '../src/sim/fingerprint';

describe('power', () => {
  it('is as good as the one of the browser', () => {
    for (const base of [0.05, 0.94, 1, 1.12, 2, 2.37, 40]) for (let e = -30; e <= 60; e += 0.75) {
      expect(power(base, e) / Math.pow(base, e)).toBeCloseTo(1, 11);
    }
  });
  it('is exact where that shows', () => {
    expect(power(0.94, 0)).toBe(1);
    expect(power(1, 17)).toBe(1);
  });
});

it('hypot is the length of a line', () => expect([hypot(3, 4), hypot(-5, 12), hypot(0, 0)]).toEqual([5, 13, 0]));

it('whole games end exactly as they always did', () => {
  // A change here means that games of two versions cannot be played together. Raise PROTOCOL in `src/net/messages.ts`, and SAME_RULES_SINCE in `src/net/scores.ts` with it.
  const ends = DIFFICULTY_ORDER.map((d, i) => fingerprint(autoplay(i + 1, i % 2 ? 'expert' : 'planner', 30, d).game.state));
  expect(ends).toMatchInlineSnapshot(`
    [
      "20bbb0b1",
      "01e5ff29",
      "e8731021",
      "8cbf37dc",
    ]
  `);
});

it('no rule of the game uses a function that browsers round differently', () => {
  const files = ['src/sim', 'src/data'].flatMap((dir) => readdirSync(dir).map((f) => `${dir}/${f}`)).filter((f) => !/\/(bot|autoplay)\.ts$/.test(f));
  for (const file of files) {
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    expect(code, file).not.toMatch(/Math\.(pow|exp|expm1|log\w*|sin|cos|tan|a\w+n2?|sinh|cosh|tanh|cbrt|hypot|random)\b(?<!Math\.abs)|\*\*/);
  }
});
