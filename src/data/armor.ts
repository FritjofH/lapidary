import type { GemType, TowerDef } from './towers';
import type { CreepKind } from './waves';

export type AttackType = 'sharp' | 'heavy' | 'fire' | 'cold';
export type ArmorType = 'hide' | 'fur' | 'scales' | 'shell' | 'slime' | 'wings' | 'stone';

export const ATTACK_NAMES: Record<AttackType, string> = { sharp: 'Sharp', heavy: 'Heavy', fire: 'Fire', cold: 'Cold' };
export const ARMOR_NAMES: Record<ArmorType, string> = { hide: 'Hide', fur: 'Fur', scales: 'Scales', shell: 'Shell', slime: 'Slime', wings: 'Wings', stone: 'Stone' };

export const ATTACK_OF: Record<GemType, AttackType> = { D: 'sharp', Y: 'sharp', P: 'heavy', G: 'heavy', R: 'fire', E: 'fire', B: 'cold', Q: 'cold' };
/** A special tower attacks like its main gem. */
export const attackOf = (def: TowerDef) => ATTACK_OF[def.colors[0]];

export const ARMOR_OF: Record<CreepKind, ArmorType> = {
  normal: 'hide', swarm: 'fur', fast: 'scales', armored: 'shell', warded: 'slime', flying: 'wings', boss: 'hide', test: 'stone',
};

export const WEAK = 1.3, RESIST = 0.75;
/** Each armour is weak to one attack and resists another. Stone treats all alike, so a damage test is fair. */
const MATCH: Record<ArmorType, { weak?: AttackType; resists?: AttackType }> = {
  hide: { weak: 'sharp', resists: 'cold' }, fur: { weak: 'fire', resists: 'heavy' }, scales: { weak: 'cold', resists: 'fire' },
  shell: { weak: 'heavy', resists: 'sharp' }, slime: { weak: 'fire', resists: 'cold' }, wings: { weak: 'sharp', resists: 'heavy' }, stone: {},
};
export const matchOf = (kind: CreepKind) => MATCH[ARMOR_OF[kind]];

export function typeFactor(attack: AttackType, kind: CreepKind): number {
  const { weak, resists } = matchOf(kind);
  return attack === weak ? WEAK : attack === resists ? RESIST : 1;
}
