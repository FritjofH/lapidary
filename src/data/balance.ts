export interface Point { x: number; y: number }

export const SIZE = 37;
/** Entrance, five checkpoints, castle. The legs cross in the middle, so a central maze is walked several times. */
export const WAYPOINTS: readonly Point[] = [
  { x: 4, y: 4 }, { x: 4, y: 18 }, { x: 32, y: 18 }, { x: 32, y: 4 }, { x: 18, y: 4 }, { x: 18, y: 32 }, { x: 32, y: 32 },
];

export const TICK = 1 / 30;
/** For each player, in a game with 1, 2, 3 or 4 of them. */
export const GEMS_PER_ROUND = [5, 5, 4, 3];
export const MAX_QUALITY = 6;
export const CASTLE_HP = 100;

/** Percent chance of quality 1–5 at each level. Quality 6 only comes from merging. */
export const ODDS: readonly (readonly number[])[] = [
  [100, 0, 0, 0, 0],
  [75, 25, 0, 0, 0],
  [55, 33, 12, 0, 0],
  [42, 32, 20, 6, 0],
  [32, 30, 23, 11, 4],
  [23, 27, 26, 16, 8],
  [14, 23, 28, 22, 13],
  [8, 18, 27, 28, 19],
];
/** Gold to go from level n to n + 1. */
export const LEVEL_COST: readonly number[] = [40, 90, 170, 300, 480, 720, 1050];

/** Waves followed by a damage test. */
export const TESTS: readonly number[] = [15, 30, 50];

export type Medal = 'bronze' | 'silver' | 'gold';
/** Score needed for each medal, per damage test, and the gold it pays. Fitted to games of the bot with `tools/scores.ts`. */
export const MEDALS: readonly Record<Medal, { score: number; gold: number }>[] = [
  { bronze: { score: 4500, gold: 25 }, silver: { score: 10000, gold: 50 }, gold: { score: 15000, gold: 80 } },
  { bronze: { score: 50000, gold: 50 }, silver: { score: 150000, gold: 100 }, gold: { score: 400000, gold: 160 } },
  { bronze: { score: 1200000, gold: 100 }, silver: { score: 2000000, gold: 200 }, gold: { score: 3500000, gold: 320 } },
];
export function medalFor(test: number, score: number): Medal | null {
  const row = MEDALS[test];
  return (['gold', 'silver', 'bronze'] as const).find((m) => score >= row[m].score) ?? null;
}

/** Share of the gems that a wish decides, by its strength. The strongest wish also makes those gems one quality better. */
export const WISH_CHANCE: readonly number[] = [0.3, 0.45, 0.6];
export const MAX_WISH = WISH_CHANCE.length;
/** Gold to make a wish of `strength`, on top of the weaker ones before it. */
export const wishCost = (wave: number, strength: number) => Math.round((20 + wave * 2) * (0.5 + strength * 0.5));
export const DOWNGRADE_COST = 15;
export const REPAIR_HP = 5;
export const repairCost = (done: number) => 40 + 20 * done;

export const swapCost = (done: number) => 50 + 25 * done;

export const MAX_MVP = 10;
export const MVP_DAMAGE = 0.1;
/** Every ten kills make a tower stronger, up to a limit. */
export const KILL_BONUS = { every: 10, amount: 0.1, most: 1.2 };
export const killBonus = (kills: number) => Math.min(KILL_BONUS.most, Math.floor(kills / KILL_BONUS.every) * KILL_BONUS.amount);
export const MVP_AURA = { amount: 0.25, radius: 4 };

export const MAX_SLOW = 0.75;
/** Share of slow and stun that a boss feels. */
export const BOSS_CONTROL = 0.4;
