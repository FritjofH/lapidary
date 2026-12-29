import { CASTLE_HP, killBonus, LEVEL_COST } from '../data/balance';
import { ADDS, PLAIN, RELIC_CHOICES, RELIC_IDS, RELIC_WAVES, RELICS, ROUGH_FROM, type Perks, type RelicId } from '../data/relics';
import { slateCost } from '../data/slates';
import { GEM_TYPES, type GemType } from '../data/towers';
import { extraAfter, waveFor, type Wave } from '../data/waves';
import { random, type GameState } from './state';

function add(sum: Perks, id: RelicId): Perks {
  const all = { ...sum } as Record<keyof Perks, number | boolean>;
  for (const [key, v] of Object.entries(RELICS[id].perks) as [keyof Perks, number | boolean][])
    all[key] = typeof v === 'boolean' ? v && (all[key] as boolean) : ADDS.includes(key) ? (all[key] as number) + v : (all[key] as number) * v;
  return all as unknown as Perks;
}

/** Everything the relics of this game change. */
export const perksOf = ({ expedition }: Pick<GameState, 'expedition'>): Perks => (expedition?.relics.length ? expedition.relics.reduce(add, PLAIN) : PLAIN);

/** Draws `count` of a list. Only the seed and `salt` decide. */
function draw<T>(seed: number, salt: number, list: readonly T[], count: number): T[] {
  const dice = { rng: (seed + Math.imul(salt, 0x9e3779b1)) >>> 0 }, left = [...list], drawn: T[] = [];
  while (drawn.length < count && left.length > 0) drawn.push(...left.splice(Math.floor(random(dice) * left.length), 1));
  return drawn;
}

/** The gem types that Narrow Vein takes away in this game. */
export const veinOf = ({ seed }: Pick<GameState, 'seed'>): GemType[] => draw(seed, 0x51, GEM_TYPES, RELICS.vein.perks.lost!);
export const lostGems = (s: GameState): GemType[] => (perksOf(s).lost > 0 ? veinOf(s) : []);
export function gemsLeft(s: GameState): readonly GemType[] {
  const lost = lostGems(s);
  return lost.length > 0 ? GEM_TYPES.filter((g) => !lost.includes(g)) : GEM_TYPES;
}

/** Whether a relic would do any good now. */
const isUseful = (s: GameState, id: RelicId) => id !== 'rough' || (s.level >= ROUGH_FROM && s.level <= LEVEL_COST.length);

/** What to choose from after a wave, or null when there is nothing to choose. */
export function offerAfter(s: GameState, wave: number): RelicId[] | null {
  if (!s.expedition || !RELIC_WAVES.includes(wave)) return null;
  const { relics } = s.expedition;
  return draw(s.seed, wave, RELIC_IDS.filter((id) => !relics.includes(id) && isUseful(s, id)), RELIC_CHOICES);
}

export function takeRelic(s: GameState, id: RelicId): string | null {
  const { expedition: e } = s;
  if (!e?.offer) return 'There is no relic to choose.';
  if (!e.offer.includes(id)) return 'That relic is not on offer.';
  e.relics.push(id);
  e.offer = null;
  s.castle = Math.min(s.castle, vaultOf(s));
  return null;
}

/** The most the vault holds. */
export const vaultOf = (s: GameState) => CASTLE_HP * perksOf(s).vault;
export const killBonusIn = (s: GameState, kills: number) => killBonus(kills) * perksOf(s).kills;
/** What the next slate costs. */
export const slatePrice = (s: GameState) => Math.round(slateCost(s.slates.length) * perksOf(s).slates);

/** A wave as the relics make it. The colossus is a measure, and stays as it is. */
export function changed<W extends Wave>(w: W, { gold, health, wings, ground, pace }: Perks): W {
  if (w.kind === 'test') return w;
  const flies = w.kind === 'flying';
  return { ...w, hp: Math.round(w.hp * health * (flies ? wings : 1)), bounty: Math.round(w.bounty * gold), speed: w.speed * pace * (flies ? 1 : ground) };
}

export const waveIn = (s: GameState, n: number, players: number): Wave => changed(waveFor(n, s.difficulty, players), perksOf(s));
export function extraIn(s: GameState, n: number, players: number): Wave | null {
  const extra = extraAfter(n, s.difficulty, players);
  return extra && changed(extra, perksOf(s));
}
