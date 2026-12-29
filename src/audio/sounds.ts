import type { GemType } from '../data/towers';
import { anyNote, between, type Instrument, note, type Tone } from './instrument';

export type SoundName =
  | 'place' | 'keep' | 'merge' | 'special' | 'refuse' | 'wave' | 'boss' | 'death' | 'fall' | 'shed'
  | 'bolt' | 'leak' | 'mend' | 'win' | 'lose' | 'level' | 'click' | 'ping';

const run = (i: Instrument, steps: number[], gap: number, tone: Tone) =>
  steps.forEach((step, n) => i.glass(note(step), { ...tone, at: n * gap }));

/** Short bursts after each other, like something breaking. */
const crumble = (i: Instrument, pitches: number[], gap: number, tone: Tone) =>
  pitches.forEach((pitch, n) => i.grit(pitch * between(0.9, 1.1), { ...tone, at: (tone.at ?? 0) + n * gap }));

export const SOUNDS: Record<SoundName, (i: Instrument) => void> = {
  click: (i) => i.glass(note(15), { gain: 0.18, decay: 0.12 }),
  ping: (i) => run(i, [15, 20], 0.1, { gain: 0.2, decay: 0.6 }),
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
  death: (i) => {
    crumble(i, [1700, 1150, 750], 0.03, { gain: 0.5, decay: 0.09 });
    i.sine(between(200, 250), { at: 0.03, gain: 0.4, decay: 0.29 }, 55);
    i.grit(600, { at: 0.04, gain: 0.45, decay: 0.29 }, 160);
  },
  fall: (i) => {
    i.thump(75, { gain: 1, decay: 1.5 });
    i.thump(110, { at: 0.28, gain: 0.7, decay: 1.26 });
    i.grit(500, { gain: 0.9, decay: 1.7 }, 70);
    crumble(i, [1500, 700, 1100, 500, 850, 400, 600], 0.17, { at: 0.2, gain: 0.35, decay: 0.22 });
  },
  /** A coat of armour bursts. */
  shed: (i) => {
    i.thump(95, { gain: 0.9, decay: 0.8 });
    crumble(i, [2400, 1300, 1900, 900, 600], 0.06, { gain: 0.5, decay: 0.14 });
    i.grit(400, { at: 0.12, gain: 0.5, decay: 1 }, 90);
  },
  bolt: (i) => {
    crumble(i, [4200, 2600, 3400, 1800], 0.035, { gain: 0.35, decay: 0.055 });
    i.grit(1500, { gain: 0.4, decay: 0.54 }, 180);
    i.thump(150, { gain: 0.4, decay: 0.36 });
  },
  leak: (i) => { i.thump(100, { gain: 0.7, decay: 0.5 }); [3, 2].forEach((step, n) => i.hum(note(step), { at: n * 0.14, gain: 0.2, decay: 0.7 })); },
  mend: (i) => run(i, [13, 15], 0.1, { gain: 0.08, decay: 0.9, attack: 0.02 }),
  level: (i) => run(i, [5, 10, 12, 15], 0.1, { gain: 0.16, decay: 1.5 }),
  win: (i) => {
    run(i, [5, 8, 10, 13, 15, 18, 20], 0.14, { gain: 0.16, decay: 2.6 });
    for (const step of [0, 3, 5]) i.glass(note(step), { at: 1, gain: 0.14, decay: 4, attack: 0.2 });
  },
  lose: (i) => { run(i, [10, 8, 6, 5, 3, 0], 0.26, { gain: 0.17, decay: 2.2 }); i.stone(60, { at: 1.5, gain: 0.5, decay: 1.5 }); },
};

/** `power` runs from 0, a scratch, to 1, a blow that fells a creature. `boom` is for blows that splash. */
export interface Blow { gem: GemType; power: number; crit: boolean; boom: boolean }

/** What each gem's shot does as it lands, on top of the thump that all blows share. `v` is loudness. */
const LANDING: Record<GemType, (i: Instrument, v: number) => void> = {
  D: (i, v) => i.grit(3000, { gain: v, decay: 0.06 }, 1400),
  Y: (i, v) => crumble(i, [2600, 2000], 0.028, { gain: v * 0.85, decay: 0.055 }),
  B: (i, v) => crumble(i, [2800, 2000, 1400], 0.022, { gain: v * 0.8, decay: 0.055 }),
  Q: (i, v) => i.grit(1500, { gain: v * 0.9, decay: 0.14 }, 350),
  G: (i, v) => { i.sine(280, { gain: v * 0.6, decay: 0.22 }, 70); i.grit(800, { gain: v, decay: 0.18 }, 230); },
  R: (i, v) => { i.grit(1900, { gain: v * 0.5, decay: 0.055 }); i.grit(900, { gain: v, decay: 0.43 }, 170); },
  P: (i, v) => { i.grit(420, { gain: v * 1.2, decay: 0.22 }, 150); i.thump(75, { gain: v * 0.7, decay: 0.54 }); },
  E: (i, v) => { i.sine(330, { gain: v * 0.5, decay: 0.25 }, 90); i.grit(1000, { gain: v * 0.6, decay: 0.09 }); },
};

/** Harder blows are deeper, longer and louder. */
export function strike(i: Instrument, { gem, power, crit, boom }: Blow) {
  const loud = 0.35 + power * 0.5;
  i.thump((165 - power * 75) * between(0.93, 1.07), { gain: loud, decay: 0.18 + power * 0.15 });
  LANDING[gem](i, loud * 1.5);
  if (boom) {
    i.thump(62, { at: 0.02, gain: loud * 0.7, decay: 0.58 });
    i.grit(260, { at: 0.02, gain: loud * 0.5, decay: 0.47 }, 80);
  }
  if (crit) smash(i);
}

function smash(i: Instrument) {
  i.thump(88, { gain: 0.9, decay: 0.75 });
  i.grit(3400, { gain: 0.6, decay: 0.08 }, 1500);
  i.grit(1100, { gain: 0.75, decay: 0.54 }, 140);
}
