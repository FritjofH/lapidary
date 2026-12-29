import { ARMOR_NAMES, ARMOR_OF, ATTACK_NAMES, attackOf, matchOf } from '../data/armor';
import { slateDef, type SlateKind } from '../data/slates';
import { TOWERS, type AuraStat, type CurseStat, type Effect } from '../data/towers';
import type { CreepKind } from '../data/waves';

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

export function describeEffect(e: Effect): string {
  switch (e.k) {
    case 'slow': return `Slows by ${pct(e.pct)}${e.splash ? `, also within ${e.splash} cells` : ''}`;
    case 'poison': return `Poisons for ${e.dps} magic damage per second`;
    case 'armor': return `Hits remove ${e.amount} armour`;
    case 'cleave': return `Deals ${pct(e.pct)} damage to others within ${e.radius} cells`;
    case 'multi': return `Hits up to ${e.targets} targets at once`;
    case 'crit': return `${pct(e.chance)} chance to deal ${e.mult}× damage`;
    case 'chain': return `${pct(e.chance)} chance of lightning: ${e.damage} magic damage to ${e.targets} creeps`;
    case 'stun': return `${pct(e.chance)} chance to stun for ${e.time} s`;
    case 'airBonus': return `${e.mult}× damage to flyers`;
    case 'burn': return `Burns all within ${e.radius} cells for ${e.dps} magic damage per second`;
    case 'aura': return AURA[e.stat](e.amount);
    case 'curse': return `Nearby ${e.airOnly ? 'flyers' : 'creeps'} ${CURSE[e.stat](e.amount)}`;
    case 'spores': return `Poisons all who walk over it for ${e.dps} magic damage per second`;
    case 'hold': return `Holds each creep that walks over it for ${e.time} s`;
    case 'greed': return `${pct(e.chance)} chance of ${e.mult}× gold for a kill`;
    case 'mend': return `${pct(e.chance)} chance to repair the vault by 1 for a kill`;
  }
}

export const describeTower = (kind: string) => TOWERS[kind].effects.map(describeEffect);

export const describeSlate = (kind: SlateKind, power: number): string[] => slateDef(kind, power).effects.map(describeEffect);

/** Names of the armours that pass, each once: two kinds of creep can wear the same. */
function armours(test: (kind: CreepKind) => boolean) {
  const kinds = (Object.keys(ARMOR_OF) as CreepKind[]).filter(test);
  return [...new Set(kinds.map((kind) => ARMOR_NAMES[ARMOR_OF[kind]]))].join(' and ');
}

/** Such as "Sharp attack: strong against Hide and Wings, weak against Shell". Empty for a tower that does not attack. */
export function attackLine(kind: string): string {
  const def = TOWERS[kind], attack = attackOf(def);
  if (def.damage === 0) return '';
  const strong = armours((k) => matchOf(k).weak === attack), weak = armours((k) => matchOf(k).resists === attack);
  return `${ATTACK_NAMES[attack]} attack: strong against ${strong}, weak against ${weak}`;
}
