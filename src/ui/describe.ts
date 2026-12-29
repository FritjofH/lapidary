import { ARMOR_NAMES, ATTACK_NAMES, attackOf, matchOf, type ArmorType, type AttackType, type FACTORS } from '../data/armor';
import { slateDef, type SlateKind } from '../data/slates';
import { TOWERS, type AuraStat, type CurseStat, type Effect } from '../data/towers';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const AURA: Record<AuraStat, (v: number) => string> = {
  speed: (v) => `Nearby towers attack ${pct(v)} faster`,
  damage: (v) => `Nearby towers deal ${pct(v)} more damage`,
  range: (v) => `Nearby towers reach ${v} cells further`,
  crit: (v) => `Nearby towers get a ${pct(v)} chance to hit twice as hard`,
};
const CURSE: Record<CurseStat, (v: number) => string> = {
  slow: (v) => `are ${pct(v)} slower`,
  armor: (v) => `lose ${v} armour`,
  magic: (v) => `lose ${pct(v)} magic resistance`,
};

const EFFECT: { [K in Effect['k']]: (e: Extract<Effect, { k: K }>) => string } = {
  slow: (e) => `Slows by ${pct(e.pct)}${e.splash ? `, also within ${e.splash} cells` : ''}`,
  poison: (e) => `Poisons for ${e.dps} magic damage per second`,
  armor: (e) => `Hits remove ${e.amount} armour`,
  cleave: (e) => `Deals ${pct(e.pct)} damage to others within ${e.radius} cells`,
  multi: (e) => `Hits up to ${e.targets} targets at once`,
  crit: (e) => `${pct(e.chance)} chance to deal ${e.mult}× damage`,
  chain: (e) => `${pct(e.chance)} chance of lightning: ${e.damage} magic damage to ${e.targets} creeps`,
  stun: (e) => `${pct(e.chance)} chance to stun for ${e.time} s`,
  airBonus: (e) => `${e.mult}× damage to flyers`,
  burn: (e) => `Burns all within ${e.radius} cells for ${e.dps} magic damage per second`,
  aura: (e) => AURA[e.stat](e.amount),
  curse: (e) => `Nearby ${e.airOnly ? 'flyers' : 'creeps'} ${CURSE[e.stat](e.amount)}`,
  spores: (e) => `Poisons all who walk over it for ${e.dps} magic damage per second`,
  hold: (e) => `Holds each creep that walks over it for ${e.time} s`,
  greed: (e) => `${pct(e.chance)} chance of ${e.mult}× gold for a kill`,
  mend: (e) => `${pct(e.chance)} chance to repair the vault by 1 for a kill`,
};
export const describeEffect = (e: Effect) => (EFFECT[e.k] as (e: Effect) => string)(e);

export const describeTower = (kind: string) => TOWERS[kind].effects.map(describeEffect);

export const describeSlate = (kind: SlateKind, power: number): string[] => slateDef(kind, power).effects.map(describeEffect);

const LIST = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** Names of the armours for which an attack has one of these ranks. */
function armours(attack: AttackType, ranks: readonly (keyof typeof FACTORS)[]) {
  const all = Object.keys(ARMOR_NAMES) as ArmorType[];
  return LIST.format(all.filter((armor) => ranks.some((rank) => matchOf(armor)?.[rank] === attack)).map((armor) => ARMOR_NAMES[armor]));
}

/** Such as "Fire attack: strong against Hide, Fur and Gilt, weak against Scales and Wings". Empty for a tower that does not attack. */
export function attackLine(kind: string): string {
  const def = TOWERS[kind], attack = attackOf(def);
  if (def.damage === 0) return '';
  return `${ATTACK_NAMES[attack]} attack: strong against ${armours(attack, ['weakest', 'weak'])}, weak against ${armours(attack, ['firm', 'firmest'])}`;
}
