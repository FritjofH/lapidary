import { onSettings, settings } from './settings';

export type SoundName =
  | 'place' | 'keep' | 'merge' | 'special' | 'refuse' | 'wave' | 'boss' | 'death' | 'hit' | 'crit'
  | 'bolt' | 'leak' | 'mend' | 'win' | 'lose' | 'level' | 'click';
export type Mood = 'build' | 'fight' | 'title' | 'off';

/** Shortest time in ms between two plays of a sound that combat can fire many times a frame. */
const COMBAT_GAP: Partial<Record<SoundName, number>> = { hit: 60, crit: 110, death: 75, bolt: 130, leak: 140, mend: 200 };
const OTHER_GAP = 30;
const MAX_VOICES = 32;
/** Combat may not fill every voice, so a boss horn or a merge is always heard. */
const MAX_COMBAT_VOICES = 16;

/** D minor pentatonic. Effects and music share it, so a busy fight still sounds in tune. */
const SCALE = [0, 3, 5, 7, 10];
const note = (step: number) => 146.83 * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] / 12);
const between = (low: number, high: number) => low + Math.random() * (high - low);
const anyNote = (low: number, high: number) => note(Math.floor(between(low, high + 1)));

/** Struck glass rings at uneven overtones: [ratio, loudness, share of the decay]. */
const GLASS = [[1, 1, 1], [2.76, 0.32, 0.5], [5.4, 0.1, 0.22]];

interface Tone { at?: number; gain?: number; decay?: number; attack?: number }
interface Music { pulse: boolean; gap: [number, number]; low: number; high: number; gain: number }

const MUSIC: Record<Exclude<Mood, 'off'>, Music> = {
  title: { pulse: false, gap: [1.4, 3.2], low: 3, high: 13, gain: 0.13 },
  build: { pulse: false, gap: [1.1, 2.8], low: 5, high: 14, gain: 0.11 },
  fight: { pulse: true, gap: [0.8, 1.7], low: 4, high: 12, gain: 0.1 },
};
const PULSE_GAP = 0.85;
const DRONE_GAP = 9;
const LOOKAHEAD = 0.6;

function noiseBuffer(ctx: BaseAudioContext, seconds: number, channels: number, shape: (progress: number) => number) {
  const buffer = ctx.createBuffer(channels, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
  }
  return buffer;
}

/** Turns notes into sound on one output. It counts its running sources. */
class Instrument {
  voices = 0;

  constructor(private readonly ctx: AudioContext, private readonly output: AudioNode, private readonly noise: AudioBuffer) {}

  glass(frequency: number, { at = 0, gain = 0.2, decay = 0.8, attack = 0.003 }: Tone = {}) {
    for (const [ratio, loudness, share] of GLASS)
      this.sine(frequency * ratio, { at, attack, gain: gain * loudness, decay: decay * share });
  }

  /** A dull knock: a falling low tone with a little grit. */
  stone(frequency: number, { at = 0, gain = 0.4, decay = 0.22 }: Tone = {}) {
    this.sine(frequency, { at, gain, decay }, frequency * 0.55);
    this.grit(frequency * 6, { at, gain: gain * 0.5, decay: decay * 0.4 });
  }

  sine(frequency: number, tone: Tone, slideTo = frequency) {
    const source = this.ctx.createOscillator();
    const start = this.ctx.currentTime + (tone.at ?? 0);
    source.frequency.setValueAtTime(frequency, start);
    if (slideTo !== frequency) source.frequency.exponentialRampToValueAtTime(slideTo, start + (tone.decay ?? 0.5));
    this.sound(source, source, tone);
  }

  /** Filtered noise, gliding from one pitch to another. */
  grit(frequency: number, tone: Tone, slideTo = frequency) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    const start = this.ctx.currentTime + (tone.at ?? 0);
    filter.frequency.setValueAtTime(frequency, start);
    if (slideTo !== frequency) filter.frequency.exponentialRampToValueAtTime(slideTo, start + (tone.decay ?? 0.5));
    source.connect(filter);
    this.sound(source, filter, tone);
  }

  private sound(source: AudioScheduledSourceNode, last: AudioNode, { at = 0, gain = 0.2, decay = 0.5, attack = 0.003 }: Tone) {
    const start = this.ctx.currentTime + at, end = start + attack + decay;
    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + attack);
    envelope.gain.exponentialRampToValueAtTime(gain * 0.001, end);
    last.connect(envelope).connect(this.output);
    this.voices++;
    source.onended = () => { this.voices--; envelope.disconnect(); };
    source.start(start);
    source.stop(end + 0.02);
  }
}

const run = (i: Instrument, steps: number[], gap: number, tone: Tone) =>
  steps.forEach((step, n) => i.glass(note(step), { ...tone, at: n * gap }));

const SOUNDS: Record<SoundName, (i: Instrument) => void> = {
  click: (i) => i.glass(note(15), { gain: 0.18, decay: 0.12 }),
  place: (i) => { i.stone(130, { gain: 0.65 }); i.glass(anyNote(10, 14), { at: 0.03, gain: 0.07, decay: 0.5 }); },
  keep: (i) => run(i, [10, 13], 0.09, { gain: 0.16, decay: 1 }),
  merge: (i) => { i.stone(110, { gain: 0.25 }); run(i, [8, 10, 13, 15], 0.07, { gain: 0.15, decay: 1.2 }); },
  special: (i) => {
    run(i, [5, 8, 10, 13, 15, 18], 0.085, { gain: 0.15, decay: 2 });
    i.grit(1800, { gain: 0.05, decay: 1.2, attack: 0.3 }, 5000);
  },
  refuse: (i) => { i.stone(150, { gain: 0.3, decay: 0.12 }); i.stone(120, { at: 0.11, gain: 0.3, decay: 0.16 }); },
  wave: (i) => { for (const step of [0, 3, 5]) i.glass(note(step), { gain: 0.15, decay: 2, attack: 0.12 }); },
  boss: (i) => {
    i.stone(70, { gain: 0.55, decay: 1.2 });
    for (const step of [-5, -2, 0]) i.glass(note(step), { gain: 0.22, decay: 3.2, attack: 0.2 });
    i.grit(160, { gain: 0.3, decay: 1.8, attack: 0.3 }, 70);
  },
  hit: (i) => i.sine(anyNote(17, 21), { gain: 0.09, decay: 0.12 }),
  crit: (i) => i.glass(anyNote(15, 18), { gain: 0.18, decay: 0.35 }),
  death: (i) => { i.grit(between(1600, 2400), { gain: 0.3, decay: 0.14 }, 700); i.glass(anyNote(9, 13), { gain: 0.16, decay: 0.4 }); },
  bolt: (i) => { i.grit(2600, { gain: 0.35, decay: 0.28 }, 600); i.sine(anyNote(15, 17), { gain: 0.12, decay: 0.28 }, note(8)); },
  leak: (i) => { i.stone(85, { gain: 0.5, decay: 0.4 }); run(i, [6, 5], 0.12, { gain: 0.14, decay: 0.7 }); },
  mend: (i) => run(i, [13, 15], 0.1, { gain: 0.08, decay: 0.9, attack: 0.02 }),
  level: (i) => run(i, [5, 10, 12, 15], 0.1, { gain: 0.16, decay: 1.5 }),
  win: (i) => {
    run(i, [5, 8, 10, 13, 15, 18, 20], 0.14, { gain: 0.16, decay: 2.6 });
    for (const step of [0, 3, 5]) i.glass(note(step), { at: 1, gain: 0.14, decay: 4, attack: 0.2 });
  },
  lose: (i) => { run(i, [10, 8, 6, 5, 3, 0], 0.26, { gain: 0.17, decay: 2.2 }); i.stone(60, { at: 1.5, gain: 0.5, decay: 1.5 }); },
};

/** Slow notes that wander up and down the scale. Runs only between start() and stop(). */
class Musician {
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
    const { pulse, gap, low, high, gain } = this.music;
    this.plan('note', () => between(...gap), (at) => {
      this.step = Math.min(high, Math.max(low, this.step + Math.floor(between(-3, 4))));
      this.instrument.glass(note(this.step), { at, gain: gain * between(0.6, 1), decay: between(2.5, 4.5), attack: 0.015 });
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

/** Squared, because hearing is not linear: half way should sound like half. */
const level = (volume: number) => (settings.muted ? 0 : volume ** 2 * 1.8);

class Engine {
  private readonly soundLevel: GainNode;
  private readonly musicLevel: GainNode;
  private readonly effects: Instrument;
  private readonly musician: Musician;
  private readonly lastPlayed = new Map<SoundName, number>();
  private mood: Mood = 'off';

  constructor(private readonly ctx: AudioContext) {
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 8, attack: 0.004, release: 0.2 });
    limiter.connect(ctx.destination);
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
    fader.connect(this.musicLevel);
    this.musician = new Musician(ctx, fader, noise);

    this.followSettings();
    onSettings(() => this.followSettings());
    document.addEventListener('visibilitychange', () => this.followTab());
  }

  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  play(name: SoundName) {
    if (document.hidden || settings.muted || settings.sound === 0) return;
    const combatGap = COMBAT_GAP[name], now = performance.now();
    if (this.effects.voices >= (combatGap === undefined ? MAX_VOICES : MAX_COMBAT_VOICES)) return;
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < (combatGap ?? OTHER_GAP)) return;
    this.lastPlayed.set(name, now);
    SOUNDS[name](this.effects);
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
  /** A mood set before unlock() starts once sound is unlocked. */
  setMood(next: Mood) {
    mood = next;
    engine?.setMood(next);
  },
};
