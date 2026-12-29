import { KIND_INFO, type CreepKind } from './data/waves';
import type { Position } from './input';
import { magicDamage, slowNow, type Creep } from './sim/combat';
import { num, percent } from './ui/format';

/** One of them. The others are already named as one. */
const ONE: Partial<Record<CreepKind, string>> = { normal: 'Spider', swarm: 'Rat', fast: 'Viper', armored: 'Crab', warded: 'Rune frog', flying: 'Wasp' };

export function foeName({ kind, gilded }: Creep): string {
  const name = ONE[kind] ?? KIND_INFO[kind].name;
  return gilded ? `Gilded ${name.toLowerCase()}` : name;
}

/** Something towers did to a creature. `left` is in seconds, or null while a tower nearby keeps it up. */
export interface Condition { name: string; effect: string; left: number | null }

const slowed = (c: Creep): Condition | false =>
  slowNow(c) > 0 && { name: 'Slowed', effect: `${percent(slowNow(c))} slower`, left: c.curse.slow >= c.slow.value ? null : c.slow.left };

const poisoned = ({ poison, ...c }: Creep): Condition | false =>
  poison.left > 0 && poison.by !== null && { name: 'Poisoned', effect: `${num(magicDamage(poison.by, c, poison.value))} damage a second`, left: poison.left };

function cursed({ curse }: Creep): Condition | false {
  const lost = [curse.armor > 0 && `${num(curse.armor)} less armour`, curse.magic > 0 && `${percent(curse.magic)} less magic resist`].filter(Boolean);
  return lost.length > 0 && { name: 'Cursed', effect: lost.join(', '), left: null };
}

export function conditionsOf(c: Creep): Condition[] {
  return [
    c.stun > 0 && { name: 'Stunned', effect: 'cannot move', left: c.stun }, slowed(c), poisoned(c),
    c.shred.left > 0 && { name: 'Armour broken', effect: `${num(c.shred.value)} less armour`, left: c.shred.left }, cursed(c),
  ].filter((o) => o !== false);
}

/** Where a creature is on screen, and how large. */
export interface Spot extends Position { creep: Creep; radius: number }

/** Pixels beside a creature that still count: it is small, and it moves. */
const NEAR_MISS = 14;

/** The creature under the mouse. Where a tower stands only a direct hit counts, so that towers stay easy to click. */
export function foeAt(spots: readonly Spot[], at: Position, overTower: boolean): Creep | null {
  const slack = overTower ? 0 : NEAR_MISS, away = (s: Spot) => Math.hypot(s.x - at.x, s.y - at.y);
  const [nearest] = spots.filter((s) => away(s) <= s.radius + slack).sort((a, b) => away(a) - away(b));
  return nearest?.creep ?? null;
}
