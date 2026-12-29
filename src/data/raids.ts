import type { Difficulty } from './difficulty';
import { packWave, purseOf, WAVES, type Wave, type WildKind } from './waves';

/** Sizes and prices were fitted with `tools/raids.ts`. `hp` compares each creature with one of an ordinary wave, and `price` is in shares of the gold that a whole wave brings. */
interface Pack { kind: WildKind; count: number; hp: number; price: number; hint: string }

export const PACKS = {
  rats: { kind: 'swarm', count: 6, hp: 2, price: 0.65, hint: 'Many at once. Hard on a maze without area damage.' },
  vipers: { kind: 'fast', count: 3, hp: 2, price: 0.65, hint: 'Quick. Hard on a short maze.' },
  crabs: { kind: 'armored', count: 3, hp: 2, price: 0.65, hint: 'Heavy armour. Hard on towers with physical damage.' },
} satisfies Record<string, Pack>;
export type PackId = keyof typeof PACKS;
export const PACK_IDS = Object.keys(PACKS) as PackId[];
export const isPack = (v: unknown): v is PackId => typeof v === 'string' && Object.hasOwn(PACKS, v);

/** The first wave that can bring attacks, the last one, and how many can come with one wave. */
export const RAIDS = { first: 5, last: WAVES.length, most: 3 };

/** For a player who is at wave `n`. */
export const raidPrice = (pack: PackId, n: number) => Math.round(purseOf(n) * PACKS[pack].price);

/** The creatures of a pack that comes with wave `n`. */
export const raidWave = (pack: PackId, n: number, difficulty: Difficulty): Wave => {
  const { kind, count, hp } = PACKS[pack], wave = packWave(kind, n, difficulty);
  return { ...wave, count, hp: Math.round(wave.hp * hp) };
};
