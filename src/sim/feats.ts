import { ODDS } from '../data/balance';
import type { Tower } from './state';

/** What the awards after a game are given for. */
export interface Feats {
  /** The most damage one tower dealt in one wave. */
  strike: { kind: string; wave: number; amount: number } | null;
  /** The least likely gem. `chance` is that of its quality or a better one, in percent. */
  luck: { kind: string; wave: number; chance: number } | null;
  /** Waves in a row without a leak: now, and at best. */
  clean: number;
  cleanest: number;
}

export const noFeats = (): Feats => ({ strike: null, luck: null, clean: 0, cleanest: 0 });

export function noteGem(feats: Feats, kind: string, wave: number, level: number, quality: number): void {
  const chance = ODDS[level - 1].slice(quality - 1).reduce((a, b) => a + b, 0);
  if (chance < (feats.luck?.chance ?? 100)) feats.luck = { kind, wave, chance };
}

export function noteWave(feats: Feats, wave: number, leaked: boolean, best: Tower | null): void {
  feats.clean = leaked ? 0 : feats.clean + 1;
  feats.cleanest = Math.max(feats.cleanest, feats.clean);
  if (best && best.waveDamage > (feats.strike?.amount ?? 0)) feats.strike = { kind: best.kind, wave, amount: best.waveDamage };
}
