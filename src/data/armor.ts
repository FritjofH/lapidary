import type { GemType, TowerDef } from './towers';
import type { CreepKind } from './waves';

export type AttackType = 'sharp' | 'heavy' | 'storm' | 'venom' | 'fire' | 'cold';
export type ArmorType = 'hide' | 'fur' | 'scales' | 'shell' | 'slime' | 'wings' | 'royal' | 'gilt' | 'stone';

export const ATTACK_NAMES: Record<AttackType, string> = { sharp: 'Sharp', heavy: 'Heavy', storm: 'Storm', venom: 'Venom', fire: 'Fire', cold: 'Cold' };
export const ARMOR_NAMES: Record<ArmorType, string> = {
  hide: 'Hide', fur: 'Fur', scales: 'Scales', shell: 'Shell', slime: 'Slime', wings: 'Wings', royal: 'Royal', gilt: 'Gilt', stone: 'Stone',
};

export const ATTACK_OF: Record<GemType, AttackType> = { D: 'sharp', P: 'heavy', Q: 'heavy', Y: 'storm', E: 'storm', G: 'venom', R: 'fire', B: 'cold' };
/** A special tower attacks like its main gem. Its poison, burn and lightning count as that attack too. */
export const attackOf = (def: TowerDef) => ATTACK_OF[def.colors[0]];

export const ARMOR_OF: Record<CreepKind, ArmorType> = {
  normal: 'hide', swarm: 'fur', fast: 'scales', armored: 'shell', warded: 'slime', flying: 'wings', boss: 'royal', final: 'shell', test: 'stone', packrat: 'fur',
};
/** The last boss sheds its coat for the next one each time it loses a third of its health. */
export const FINAL_COATS: readonly ArmorType[] = ['shell', 'scales', 'hide'];

/** Damage of the attack an armour is weakest to, the next one, the one it resists somewhat, and the one it resists most. */
export const FACTORS = { weakest: 1.4, weak: 1.2, firm: 0.85, firmest: 0.7 };
interface Match { weakest: AttackType; weak: AttackType; firm: AttackType; firmest: AttackType }

const row = (weakest: AttackType, weak: AttackType, firm: AttackType, firmest: AttackType): Match => ({ weakest, weak, firm, firmest });
/** Stone is missing: it treats all attacks alike, so a damage test is fair. */
const MATCH: Partial<Record<ArmorType, Match>> = {
  hide: row('fire', 'sharp', 'venom', 'cold'),
  fur: row('fire', 'venom', 'heavy', 'cold'),
  scales: row('cold', 'sharp', 'venom', 'fire'),
  shell: row('heavy', 'storm', 'cold', 'sharp'),
  slime: row('sharp', 'cold', 'storm', 'venom'),
  wings: row('storm', 'cold', 'fire', 'heavy'),
  royal: row('heavy', 'sharp', 'storm', 'cold'),
  gilt: row('heavy', 'fire', 'venom', 'sharp'),
};
export const matchOf = (armor: ArmorType): Match | undefined => MATCH[armor];

export function typeFactor(attack: AttackType, armor: ArmorType): number {
  const match = matchOf(armor);
  const rank = match && (Object.keys(FACTORS) as (keyof Match)[]).find((k) => match[k] === attack);
  return rank ? FACTORS[rank] : 1;
}
