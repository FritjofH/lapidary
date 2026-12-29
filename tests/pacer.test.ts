import { describe, expect, it } from 'vitest';
import { Pacer, rateFor } from '../src/pacer';

/** Pictures drawn in ten seconds on a screen that refreshes this often. */
function drawn(screen: number, limit: number) {
  const pacer = new Pacer();
  let count = 0;
  for (let i = 0; i < screen * 10; i++) if (pacer.due((i * 1000) / screen, limit)) count++;
  return count / 10;
}

describe('pictures a second', () => {
  it.each([[120, 60, 60], [60, 60, 60], [144, 60, 60], [100, 60, 60], [120, 30, 30], [60, 30, 30], [30, 60, 30], [120, Infinity, 120]])('a screen of %i Hz held to %i draws %i', (screen, limit, expected) => {
    expect(Math.abs(drawn(screen, limit) - expected)).toBeLessThan(1);
  });
  it('does not hurry to catch up after a pause', () => {
    const pacer = new Pacer();
    pacer.due(0, 60);
    expect([5000, 5004, 5008, 5017].map((t) => pacer.due(t, 60))).toEqual([true, false, false, true]);
  });
});

describe('how fast to draw', () => {
  const still = { wave: false, stopped: false, focused: true, sinceInput: 60 };
  it('is calm when nothing happens', () => {
    for (const rate of ['saving', 'smooth', 'full'] as const) expect(rateFor(rate, still)).toBe(30);
  });
  it('is quick during a wave and right after the player did something', () => {
    expect(rateFor('smooth', { ...still, wave: true })).toBe(60);
    expect(rateFor('smooth', { ...still, sinceInput: 0.2 })).toBe(60);
    expect(rateFor('full', { ...still, wave: true })).toBe(Infinity);
    expect(rateFor('saving', { ...still, wave: true, sinceInput: 0 })).toBe(30);
  });
  it('is calm in a wave that stands still or that nobody plays', () => {
    expect(rateFor('smooth', { ...still, wave: true, stopped: true })).toBe(30);
    expect(rateFor('smooth', { ...still, wave: true, focused: false })).toBe(30);
  });
});
