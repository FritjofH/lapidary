import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Blows, powerOf } from '../src/audio/blows';
import type { Blow } from '../src/audio/sounds';
import { fakeAudio } from './fakeAudio';

beforeEach(() => { vi.resetModules(); });

async function start() {
  const fake = fakeAudio(), { audio } = await import('../src/audio');
  audio.unlock();
  const hit = async (kind: string, share: number, crit = false) => {
    fake.tones.length = fake.noises.length = 0;
    fake.clock.now += 1000;
    audio.hit(kind, share, crit);
    await Promise.resolve();
    return { tones: [...fake.tones], noises: [...fake.noises] };
  };
  return { ...fake, audio, hit };
}

/** A steady high tone is what a tapped glass sounds like. */
const rings = (tones: { from: number; to: number }[]) => tones.filter((t) => t.from > 500 && t.from === t.to);

describe('blows', () => {
  it.each(['B3', 'D3', 'E3', 'G3', 'P3', 'Q3', 'R3', 'Y3'])('%s lands with a thump and a crack, and does not ring', async (kind) => {
    const { hit } = await start();
    for (const crit of [false, true]) {
      const { tones, noises } = await hit(kind, 0.1, crit);
      expect(rings(tones)).toEqual([]);
      expect(tones.some((t) => t.from < 200 && t.to < t.from)).toBe(true);
      expect(noises.length).toBeGreaterThan(0);
    }
  });
  it('sound deeper the harder they are', async () => {
    const { hit } = await start();
    const light = await hit('D1', 0.001), heavy = await hit('D1', 1);
    expect(heavy.tones[0].from).toBeLessThan(light.tones[0].from * 0.7);
  });
  it.each(['death', 'fall', 'bolt', 'leak'] as const)('%s does not ring either', async (name) => {
    const { audio, tones } = await start();
    tones.length = 0;
    audio.play(name);
    expect(tones.length).toBeGreaterThan(0);
    expect(rings(tones)).toEqual([]);
  });
});

describe('a busy fight', () => {
  const blow = (power: number, crit = false): Blow => ({ gem: 'D', power, crit, boom: false });
  it('lets the hardest blow of a frame be heard, whatever the order', () => {
    const blows = new Blows();
    for (const p of [0.1, 0.9, 0.3]) blows.add(blow(p));
    expect(blows.take(0)?.power).toBe(0.9);
    expect(blows.take(1000)).toBeNull();
  });
  it('lets only a much harder blow cut in on the last one', () => {
    const blows = new Blows();
    const heard = (b: Blow, now: number) => { blows.add(b); return blows.take(now) !== null; };
    expect([heard(blow(0.3), 0), heard(blow(0.4), 10), heard(blow(0.8), 20), heard(blow(0.3), 100)]).toEqual([true, false, true, true]);
  });
  it('spaces out the smashes', () => {
    const blows = new Blows();
    blows.add(blow(0.5, true));
    expect(blows.take(0)?.crit).toBe(true);
    blows.add(blow(0.5, true));
    expect(blows.take(80)?.crit).toBe(false);
  });
  it('measures power from a scratch to a killing blow', () => {
    expect([powerOf(0), powerOf(0.001), powerOf(1), powerOf(50)].map((p) => +p.toFixed(3))).toEqual([0, 0, 1, 1]);
  });
});
