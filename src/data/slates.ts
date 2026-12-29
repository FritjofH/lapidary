import { power as raise } from '../sim/exact';
import type { Effect, GemType, TowerDef } from './towers';

export type SlateKind = 'frost' | 'venom' | 'hold' | 'rust' | 'gale' | 'ember' | 'might' | 'eagle' | 'hex' | 'serpent' | 'warden' | 'crown';

interface SlateRow { name: string; gems: GemType[]; effects: (power: number) => Effect[] }

const REACH = 1.6;
/** How far a slate helps towers. */
const HELP = 3;
const cent = (v: number) => Math.round(v * 100) / 100;
/** Slates lie on the path. They are made from gems a round left over; `power` is the sum of their qualities:
 * 2 to 10 with two gems, 3 to 15 for the rare ones with three. */
export const SLATES: Record<SlateKind, SlateRow> = {
  frost: { name: 'Frost Slate', gems: ['B', 'Q'], effects: (p) => [{ k: 'curse', stat: 'slow', amount: 0.4 + p * 0.03, radius: REACH }] },
  venom: { name: 'Venom Slate', gems: ['G', 'E'], effects: (p) => [{ k: 'spores', dps: Math.round(2 * raise(2, p / 2)), radius: REACH }] },
  hold: { name: 'Hold Slate', gems: ['D', 'P'], effects: (p) => [{ k: 'hold', time: Math.round((0.5 + p * 0.1) * 10) / 10, radius: REACH }] },
  rust: { name: 'Rust Slate', gems: ['R', 'Y'], effects: (p) => [{ k: 'curse', stat: 'armor', amount: p * 4, radius: REACH }] },
  gale: {
    name: 'Gale Slate', gems: ['B', 'D'],
    effects: (p) => [{ k: 'curse', stat: 'slow', amount: 0.3 + p * 0.03, radius: 3, airOnly: true }, { k: 'curse', stat: 'armor', amount: p * 3, radius: 3, airOnly: true }],
  },
  ember: { name: 'Ember Slate', gems: ['R', 'G'], effects: (p) => [{ k: 'burn', dps: Math.round(6 * raise(2, p / 2)), radius: REACH }] },
  might: { name: 'Might Slate', gems: ['R', 'D'], effects: (p) => [{ k: 'aura', stat: 'damage', amount: cent(0.1 + p * 0.02), radius: HELP }] },
  eagle: { name: 'Eagle Slate', gems: ['E', 'Y'], effects: (p) => [{ k: 'aura', stat: 'range', amount: cent(0.4 + p * 0.1), radius: HELP }] },
  hex: { name: 'Hex Slate', gems: ['P', 'E'], effects: (p) => [{ k: 'curse', stat: 'magic', amount: cent(0.1 + p * 0.03), radius: REACH }] },
  serpent: {
    name: 'Serpent Slate', gems: ['G', 'B', 'E'],
    effects: (p) => [{ k: 'spores', dps: Math.round(5 * raise(2, p / 3)), radius: 2 }, { k: 'curse', stat: 'slow', amount: cent(0.4 + p * 0.02), radius: 2 }],
  },
  warden: {
    name: 'Warden Slate', gems: ['D', 'P', 'R'],
    effects: (p) => [{ k: 'hold', time: Math.round((0.7 + p * 0.08) * 10) / 10, radius: 2 }, { k: 'curse', stat: 'armor', amount: p * 4, radius: 2 }],
  },
  crown: {
    name: 'Crown Slate', gems: ['P', 'Q', 'Y'],
    effects: (p) => [{ k: 'aura', stat: 'damage', amount: cent(0.1 + p * 0.02), radius: HELP }, { k: 'aura', stat: 'speed', amount: cent(0.1 + p * 0.02), radius: HELP }],
  },
};
/** The rare slates need three gems. */
export const isRare = (kind: SlateKind) => SLATES[kind].gems.length > 2;
export const SLATE_KINDS = Object.keys(SLATES) as SlateKind[];

/** Closest two slates may lie, in cells, so that they cannot be stacked on one spot. */
export const SLATE_GAP = 3;
export const slateCost = (owned: number) => 25 + 15 * owned;

/** A slate seen as a tower that never shoots, so that combat treats both alike. */
export const slateDef = (kind: SlateKind, power: number): TowerDef =>
  ({ id: kind, name: SLATES[kind].name, damage: 0, rate: 1, range: 0, effects: SLATES[kind].effects(power), colors: SLATES[kind].gems });
