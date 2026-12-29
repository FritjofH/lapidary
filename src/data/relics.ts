/** What a relic changes. Shares multiply; `gems`, `range`, `lone` and `quality` add up. */
export interface Perks {
  /** More gems to place in a round. */
  gems: number;
  merge: boolean;
  /** Gem types that never come again. */
  lost: number;
  /** More quality for every new gem. */
  quality: number;
  odds: boolean;
  /** Damage of ordinary hits, and of poison, burn and lightning. */
  hits: number;
  magic: number;
  /** Speed of attacks. */
  haste: number;
  range: number;
  /** More damage for a tower with no other tower within `LONE`, and the share the others keep. */
  lone: number;
  crowd: number;
  vault: number;
  /** What kills bring a tower. */
  kills: number;
  mvp: boolean;
  gold: number;
  health: number;
  /** Health of wasps, on top of `health`. */
  wings: number;
  /** Speed of creatures on the ground, and of all. */
  ground: number;
  pace: number;
  slates: number;
  swap: boolean;
}

export const PLAIN: Perks = {
  gems: 0, merge: true, lost: 0, quality: 0, odds: true, hits: 1, magic: 1, haste: 1, range: 0, lone: 0, crowd: 1, vault: 1, kills: 1, mvp: true,
  gold: 1, health: 1, wings: 1, ground: 1, pace: 1, slates: 1, swap: true,
};
export const ADDS: readonly (keyof Perks)[] = ['gems', 'lost', 'quality', 'range', 'lone'];

export type RelicId = 'finger' | 'vein' | 'glass' | 'oath' | 'sight' | 'blood' | 'wings' | 'hermit' | 'rough' | 'pact' | 'march' | 'mason';
export interface Relic { name: string; gives: string; costs: string; perks: Partial<Perks> }

/** Cells within which another tower keeps one from being a hermit. */
export const LONE = 3;
/** A relic is chosen after each of these waves. */
export const RELIC_WAVES: readonly number[] = [10, 20, 30, 40];
export const RELIC_CHOICES = 3;
/** Odds level from which Rough Cut is on offer. With worse odds for good, no gem would ever be good enough. */
export const ROUGH_FROM = 5;

const more = (share: number) => `${Math.round(Math.abs(share - 1) * 100)}%`;
/** Texts are made from the numbers, so that they always tell the truth. */
const relic = (name: string, perks: Partial<Perks>, tell: (p: Perks) => [gives: string, costs: string]): Relic => {
  const [gives, costs] = tell({ ...PLAIN, ...perks });
  return { name, perks, gives, costs };
};

export const RELICS: Record<RelicId, Relic> = {
  finger: relic('Sixth Finger', { gems: 1, merge: false }, () => ['You place six gems a round.', 'Gems cannot be merged any more. Recipes still work.']),
  vein: relic('Narrow Vein', { lost: 2 }, () => ['Two gem types never come again, so the others come more often.', 'Recipes that need those two are out of reach.']),
  glass: relic('Glass Vault', { hits: 1.2, magic: 1.2, vault: 0.5 }, (p) => [`All towers deal ${more(p.hits)} more damage.`, 'The vault holds only half as much.']),
  oath: relic('Hunter’s Oath', { kills: 2, mvp: false }, () => ['Kills make a tower stronger twice as fast, and twice as far.', 'No tower earns MVP stacks any more. They keep those they have.']),
  sight: relic('Long Sight', { range: 1.5, haste: 0.85 }, (p) => [`Towers reach ${p.range} cells further.`, `They attack ${more(p.haste)} slower.`]),
  blood: relic('Blood Money', { gold: 1.4, health: 1.1 }, (p) => [`Creatures carry ${more(p.gold)} more gold.`, `They have ${more(p.health)} more health.`]),
  wings: relic('Clipped Wings', { wings: 0.5, ground: 1.08 }, (p) => [`Wasps have ${more(p.wings)} less health.`, `Creatures on the ground are ${more(p.ground)} faster.`]),
  hermit: relic('Hermit Stones', { lone: 0.6, crowd: 0.9 }, (p) => [`A tower with no other tower within ${LONE} cells deals ${Math.round(p.lone * 100)}% more damage.`, `All others deal ${more(p.crowd)} less.`]),
  rough: relic('Rough Cut', { quality: 1, odds: false, health: 1.1 }, (p) => ['Every new gem is one quality better, up to perfect.', `Your odds cannot be improved any more, and creatures have ${more(p.health)} more health.`]),
  pact: relic('Alchemist’s Pact', { magic: 1.8, hits: 0.9 }, (p) => [`Poison, burn and lightning deal ${more(p.magic)} more damage.`, `Ordinary hits deal ${more(p.hits)} less.`]),
  march: relic('Forced March', { health: 0.8, pace: 1.15 }, (p) => [`Creatures have ${more(p.health)} less health.`, `They are ${more(p.pace)} faster.`]),
  mason: relic('Mason’s Mark', { slates: 0.3, swap: false }, (p) => [`Slates cost ${more(p.slates)} less.`, 'Towers cannot trade places any more.']),
};
export const RELIC_IDS = Object.keys(RELICS) as RelicId[];
export const isRelic = (v: unknown): v is RelicId => typeof v === 'string' && Object.hasOwn(RELICS, v);
