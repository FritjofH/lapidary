import { Blows, powerOf } from './audio/blows';
import { Instrument, noiseBuffer } from './audio/instrument';
import { MUSIC, Musician, type Mood } from './audio/music';
import { SOUNDS, strike, type SoundName } from './audio/sounds';
import { TOWERS } from './data/towers';
import { onSettings, settings } from './settings';

export type { Mood, SoundName };

/** Shortest time in ms between two plays of a sound that combat can fire many times a frame. */
const COMBAT_GAP: Partial<Record<SoundName, number>> = { death: 75, bolt: 130, leak: 140, mend: 200 };
const OTHER_GAP = 30;
const MAX_VOICES = 40;
/** Combat may not fill every voice, so a boss horn or a merge is always heard. */
const MAX_COMBAT_VOICES = 22;

/** Squared, because hearing is not linear: half way should sound like half. */
const level = (volume: number) => (settings.muted ? 0 : volume ** 2 * 1.8);

/** Rounds off what gets past the limiter: untouched up to 0.7, never above 1. */
const SOFT_TOP = Float32Array.from({ length: 1025 }, (_, i) => {
  // The curve covers -1 to 1; anything beyond holds its end value.
  const x = i / 512 - 1, size = Math.abs(x);
  return Math.sign(x) * (size < 0.7 ? size : 0.7 + 0.25 * Math.tanh((size - 0.7) / 0.25));
});

class Engine {
  private readonly soundLevel: GainNode;
  private readonly musicLevel: GainNode;
  /** Between the music and its volume, so that a heavy blow can push the music down for a moment. */
  private readonly duck: GainNode;
  private readonly blows = new Blows();
  private due = false;
  private readonly effects: Instrument;
  private readonly musician: Musician;
  private readonly lastPlayed = new Map<SoundName, number>();
  private mood: Mood = 'off';

  constructor(private readonly ctx: AudioContext) {
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 8, attack: 0.004, release: 0.2 });
    limiter.connect(new WaveShaperNode(ctx, { curve: SOFT_TOP })).connect(ctx.destination);
    const echo = new ConvolverNode(ctx, { buffer: noiseBuffer(ctx, 2.4, 2, (p) => (1 - p) ** 4) });
    const soften = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2800 });
    echo.connect(soften).connect(limiter);

    const channel = (volume: number, wet: number) => {
      const out = new GainNode(ctx, { gain: level(volume) });
      out.connect(limiter);
      out.connect(new GainNode(ctx, { gain: wet })).connect(echo);
      return out;
    };
    this.soundLevel = channel(settings.sound, 0.18);
    this.musicLevel = channel(settings.music, 0.6);

    const noise = noiseBuffer(ctx, 1, 1, () => 1);
    this.effects = new Instrument(ctx, this.soundLevel, noise);
    const fader = ctx.createGain();
    this.duck = ctx.createGain();
    fader.connect(this.duck).connect(this.musicLevel);
    this.musician = new Musician(ctx, fader, noise);

    this.followSettings();
    onSettings(() => this.followSettings());
    document.addEventListener('visibilitychange', () => this.followTab());
  }

  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  private get silent() { return document.hidden || settings.muted || settings.sound === 0; }

  play(name: SoundName) {
    if (this.silent) return;
    const combatGap = COMBAT_GAP[name], now = performance.now();
    if (this.effects.voices >= (combatGap === undefined ? MAX_VOICES : MAX_COMBAT_VOICES)) return;
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < (combatGap ?? OTHER_GAP)) return;
    this.lastPlayed.set(name, now);
    SOUNDS[name](this.effects);
    if (name === 'fall' || name === 'shed') this.dip(1);
  }

  /** Blows of one frame are compared before any is heard. */
  hit(kind: string, share: number, crit: boolean) {
    if (this.silent) return;
    const def = TOWERS[kind];
    this.blows.add({ gem: def.colors[0], power: powerOf(share), crit, boom: def.effects.some((e) => e.k === 'cleave') });
    if (this.due) return;
    this.due = true;
    queueMicrotask(() => this.land());
  }

  private land() {
    this.due = false;
    const blow = this.blows.take(performance.now());
    if (!blow || this.effects.voices >= (blow.crit ? MAX_VOICES : MAX_COMBAT_VOICES)) return;
    strike(this.effects, blow);
    if (blow.crit) this.dip(0.15);
  }

  /** Pushes the music down for some seconds. */
  private dip(seconds: number) {
    const { gain } = this.duck, now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.35, now, 0.012);
    gain.setTargetAtTime(1, now + seconds, 0.25);
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.followMood();
  }

  private followMood() {
    const silent = document.hidden || settings.muted || settings.music === 0;
    if (this.mood === 'off' || silent) this.musician.stop();
    else this.musician.start(MUSIC[this.mood]);
  }

  private followSettings() {
    this.soundLevel.gain.setTargetAtTime(level(settings.sound), this.ctx.currentTime, 0.02);
    this.musicLevel.gain.setTargetAtTime(level(settings.music), this.ctx.currentTime, 0.05);
    this.followMood();
  }

  private followTab() {
    this.followMood();
    if (!document.hidden) return this.resume();
    // Leave time for the fade, or the music would click off.
    setTimeout(() => { if (document.hidden) this.ctx.suspend().catch(() => {}); }, 500);
  }
}

let engine: Engine | null = null;
let mood: Mood = 'off';

export const audio = {
  /** Call on a user gesture. Safe to call on every one; it also wakes a context the browser has paused. */
  unlock() {
    if (!engine) {
      try {
        engine = new Engine(new AudioContext());
      } catch {
        return;
      }
      engine.setMood(mood);
    }
    engine.resume();
  },
  play(name: SoundName) {
    engine?.play(name);
  },
  /** A shot of a tower landing. `share` is its damage as a share of a typical creature's health. */
  hit(kind: string, share: number, crit: boolean) {
    engine?.hit(kind, share, crit);
  },
  /** A mood set before unlock() starts once sound is unlocked. */
  setMood(next: Mood) {
    mood = next;
    engine?.setMood(next);
  },
};
