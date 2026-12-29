import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bucket } from '../relay/src/bucket';
import type { Player, ToRelay } from '../src/net/messages';
import { comings, sayWhatHappened } from '../src/net/news';
import { PointerReporter } from '../src/net/pointer';

const team = (...change: Partial<Player>[]): Player[] => ['Anna', 'Bob', 'Cleo'].map((name, seat) => ({ seat, name, here: true, left: false, score: null, ...change[seat] }));

describe('news about the others', () => {
  const kinds = (before: Player[], now: Player[]) => comings(before, now, 0).map((c) => c.kind);
  it('tells who lost the connection, came back or left, each once', () => {
    const away = team({}, { here: false }), left = team({}, { here: false, left: true });
    expect([kinds(team(), away), kinds(away, away), kinds(away, team()), kinds(team(), left), kinds(away, left), kinds(left, left)]).toEqual([['away'], [], ['back'], ['left'], ['left'], []]);
  });
  it('is not about yourself, or about someone who joins', () => {
    expect(kinds(team(), team({ here: false }))).toEqual([]);
    expect(kinds([], team())).toEqual([]);
  });
  it('says who gave gold to whom', () => {
    expect(sayWhatHappened(team(), 0, 1, { type: 'give', seat: 0, gold: 10 })).toBe('Bob gave you 10 gold.');
    expect(sayWhatHappened(team(), 2, 1, { type: 'give', seat: 0, gold: 10 })).toBe('Bob gave Anna 10 gold.');
    expect(sayWhatHappened(team(), 0, 1, 'left')).toMatch(/Bob left/);
    expect(sayWhatHappened(team(), 0, 1, { type: 'startWave' })).toBeNull();
  });
});

describe('pointing', () => {
  it('is told five times a second at most, only when it changes, and ends in the right place', () => {
    const sent: ToRelay[] = [], reporter = new PointerReporter((m) => { sent.push(m); return true; });
    for (let i = 0; i <= 60; i++) reporter.update({ x: i / 10, y: 3 }, 1 / 60);
    expect(sent.length).toBeLessThanOrEqual(6);
    for (let i = 0; i < 60; i++) reporter.update({ x: 6.02, y: 3 }, 1 / 60);
    expect(sent.at(-1)).toEqual({ t: 'point', at: [6, 3] });
    const n = sent.length;
    for (let i = 0; i < 60; i++) reporter.update(null, 1 / 60);
    expect(sent.slice(n)).toEqual([{ t: 'point', at: null }]);
  });
});

describe('a bucket', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('lets a burst through, and then a steady stream', () => {
    vi.useFakeTimers();
    const bucket = new Bucket(8, 30), taken = (n: number) => Array.from({ length: n }, () => bucket.take()).filter(Boolean).length;
    expect(taken(50)).toBe(30);
    vi.advanceTimersByTime(10_000);
    expect(taken(50)).toBe(30);
  });
});
