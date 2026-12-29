import { between, Instrument, note } from './instrument';

export type Mood = 'build' | 'fight' | 'title' | 'off';

interface Music { pulse: boolean; gap: [number, number]; low: number; high: number; gain: number; voice: 'glass' | 'hum'; attack: number }

export const MUSIC: Record<Exclude<Mood, 'off'>, Music> = {
  title: { pulse: false, gap: [1.4, 3.2], low: 3, high: 13, gain: 0.13, voice: 'glass', attack: 0.015 },
  build: { pulse: false, gap: [1.1, 2.8], low: 5, high: 14, gain: 0.11, voice: 'glass', attack: 0.015 },
  fight: { pulse: true, gap: [0.8, 1.7], low: 0, high: 7, gain: 0.15, voice: 'hum', attack: 0.09 },
};
const PULSE_GAP = 0.85;
const DRONE_GAP = 9;
const LOOKAHEAD = 0.6;

/** Slow notes that wander up and down the scale. Runs only between start() and stop(). */
export class Musician {
  private timer: ReturnType<typeof setInterval> | undefined;
  private next = { note: 0, drone: 0, pulse: 0 };
  private step = 9;
  private music = MUSIC.title;
  private readonly instrument: Instrument;

  constructor(private readonly ctx: AudioContext, private readonly fader: GainNode, noise: AudioBuffer) {
    fader.gain.value = 0;
    this.instrument = new Instrument(ctx, fader, noise);
  }

  start(music: Music) {
    this.music = music;
    if (this.timer !== undefined) return;
    const now = this.ctx.currentTime;
    this.next = { note: now + 0.3, drone: now + 0.1, pulse: now + 0.1 };
    this.fade(1, 0.5);
    this.timer = setInterval(() => this.compose(), 200);
  }

  stop() {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
    this.fade(0, 0.08);
  }

  private fade(to: number, time: number) {
    this.fader.gain.cancelScheduledValues(this.ctx.currentTime);
    this.fader.gain.setTargetAtTime(to, this.ctx.currentTime, time);
  }

  private compose() {
    const { pulse, gap, low, high, gain, voice, attack } = this.music;
    this.plan('note', () => between(...gap), (at) => {
      this.step = Math.min(high, Math.max(low, this.step + Math.floor(between(-3, 4))));
      this.instrument[voice](note(this.step), { at, gain: gain * between(0.6, 1), decay: between(2.5, 4.5), attack });
    });
    this.plan('drone', () => DRONE_GAP, (at) => {
      const root = Math.random() < 0.6 ? -5 : -2;
      for (const step of [root, root + 5]) this.instrument.sine(note(step), { at, gain: 0.09, decay: 9, attack: 3 });
    });
    this.plan('pulse', () => PULSE_GAP, (at) => {
      if (pulse) this.instrument.sine(note(-5), { at, gain: 0.26, decay: 0.5, attack: 0.03 }, note(-5) * 0.9);
    });
  }

  private plan(part: keyof Musician['next'], gap: () => number, play: (at: number) => void) {
    const now = this.ctx.currentTime;
    // After a stalled timer, carry on from now rather than play the missed notes at once.
    this.next[part] = Math.max(this.next[part], now);
    while (this.next[part] < now + LOOKAHEAD) {
      play(this.next[part] - now);
      this.next[part] += gap();
    }
  }
}
