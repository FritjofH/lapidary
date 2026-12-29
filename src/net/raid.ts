import { RAIDS, type PackId } from '../data/raids';
import type { Player, Stamped } from './messages';

/** The move by which the relay tells everyone about an attack. The seat of the move is the one who attacks. */
export const RAID = 'raid';
export interface Attack { type: typeof RAID; to: number; pack: PackId; /** The wave it comes with. */ wave: number }
export const attackOf = ({ move }: Stamped) => move as Attack;

type Racer = Pick<Player, 'left' | 'score'>;
const races = (p: Racer | undefined): p is Racer & { score: object } => p?.left === false && p.score?.state === 'playing';

/** An attack gives time to get ready: it comes with the wave after the one its target is at. */
export const arrival = (target: Racer) => (target.score?.wave ?? 1) + 1;
export const attacksOn = (attacks: readonly Stamped[], to: number, wave: number) => attacks.map(attackOf).filter((a) => a.to === to && a.wave === wave).length;

/** Why one player cannot attack another now, or null. The page and the relay ask the same question. */
export function raidRefusal(players: readonly Racer[], attacks: readonly Stamped[], from: number, to: number): string | null {
  const target = players[to];
  if (from === to || !races(players[from]) || !races(target)) return 'Nobody to attack.';
  const wave = arrival(target);
  if (wave < RAIDS.first) return `Attacks start with wave ${RAIDS.first}.`;
  if (wave > RAIDS.last) return 'No wave is left to send them with.';
  return attacksOn(attacks, to, wave) >= RAIDS.most ? `Wave ${wave} is full: no more than ${RAIDS.most} attacks.` : null;
}
