import type { Effect, GemType, TowerDef } from './towers';

export type SlateKind = 'frost' | 'venom' | 'hold' | 'rust' | 'gale' | 'ember';

interface SlateRow { name: string; gems: [GemType, GemType]; effects: (power: number) => Effect[] }

const REACH = 1.6;
/** Slates lie on the path. They are made from two gems a round left over; `power` is the sum of their qualities, 2 to 10. */
export const SLATES: Record<SlateKind, SlateRow> = {
  frost: { name: 'Frost Slate', gems: ['B', 'Q'], effects: (p) => [{ k: 'curse', stat: 'slow', amount: 0.4 + p * 0.03, radius: REACH }] },
  venom: { name: 'Venom Slate', gems: ['G', 'E'], effects: (p) => [{ k: 'spores', dps: Math.round(2 * 2 ** (p / 2)), radius: REACH }] },
  hold: { name: 'Hold Slate', gems: ['D', 'P'], effects: (p) => [{ k: 'hold', time: Math.round((0.5 + p * 0.1) * 10) / 10, radius: REACH }] },
  rust: { name: 'Rust Slate', gems: ['R', 'Y'], effects: (p) => [{ k: 'curse', stat: 'armor', amount: p * 4, radius: REACH }] },
  gale: {
    name: 'Gale Slate', gems: ['B', 'D'],
    effects: (p) => [{ k: 'curse', stat: 'slow', amount: 0.3 + p * 0.03, radius: 3, airOnly: true }, { k: 'curse', stat: 'armor', amount: p * 3, radius: 3, airOnly: true }],
  },
  ember: { name: 'Ember Slate', gems: ['R', 'G'], effects: (p) => [{ k: 'burn', dps: Math.round(6 * 2 ** (p / 2)), radius: REACH }] },
};
export const SLATE_KINDS = Object.keys(SLATES) as SlateKind[];

/** Closest two slates may lie, in cells, so that they cannot be stacked on one spot. */
export const SLATE_GAP = 3;
export const slateCost = (owned: number) => 25 + 15 * owned;

/** A slate seen as a tower that never shoots, so that combat treats both alike. */
export const slateDef = (kind: SlateKind, power: number): TowerDef =>
  ({ id: kind, name: SLATES[kind].name, damage: 0, rate: 1, range: 0, effects: SLATES[kind].effects(power), colors: SLATES[kind].gems });
