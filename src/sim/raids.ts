import { raidPrice, raidWave, type PackId } from '../data/raids';
import type { Wave } from '../data/waves';
import type { GameState } from './state';

/** An attack on its way to this player, for the wave with the number `wave` or the next one after it. */
export interface Raid { from: number; pack: PackId; wave: number }
/** `heard` counts the attacks of the race that this game knows, so that each one happens once, also after a reload. */
export interface Raids { heard: number; coming: Raid[] }

/** False when this game knows that attack already. */
function isNews(s: GameState, n: number): boolean {
  s.raids ??= { heard: 0, coming: [] };
  if (n < s.raids.heard) return false;
  s.raids.heard = n + 1;
  return true;
}

/** Pays for an attack that was sent. That can leave a debt, when the gold was spent while the attack was on its way. */
export function raid(s: GameState, { n, pack }: { n: number; pack: PackId }) {
  if (isNews(s, n)) s.gold -= raidPrice(pack, s.wave);
  return null;
}

export function raided(s: GameState, { n, from, pack, wave }: Raid & { n: number }) {
  if (isNews(s, n)) s.raids!.coming.push({ from, pack, wave });
  return null;
}

/** Attacks that come with the wave being prepared or, during a wave, with one after it. */
export const raidsFor = (s: GameState): Raid[] => s.raids?.coming.filter((r) => r.wave <= s.wave) ?? [];

/** Lets the attacks for this wave loose. */
export function takeRaids(s: GameState): Wave[] {
  const now = raidsFor(s);
  if (now.length > 0) s.raids!.coming = s.raids!.coming.filter((r) => !now.includes(r));
  return now.map((r) => raidWave(r.pack, s.wave, s.difficulty));
}
