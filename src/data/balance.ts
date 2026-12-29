export interface Point { x: number; y: number }

export const SIZE = 37;
/** Entrance, five checkpoints, castle. The legs cross in the middle, so a central maze is walked several times. */
export const WAYPOINTS: readonly Point[] = [
  { x: 4, y: 4 }, { x: 4, y: 18 }, { x: 32, y: 18 }, { x: 32, y: 4 }, { x: 18, y: 4 }, { x: 18, y: 32 }, { x: 32, y: 32 },
];

export const TICK = 1 / 30;
export const GEMS_PER_ROUND = 5;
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

/** A wish makes one gem type likelier for a round. */
export const WISH_CHANCE = 0.3;
export const wishCost = (wave: number) => 20 + wave * 2;
export const DOWNGRADE_COST = 15;
export const REPAIR_HP = 5;
export const repairCost = (done: number) => 40 + 20 * done;

export const MAX_MVP = 10;
export const MVP_DAMAGE = 0.1;
export const MVP_AURA = { amount: 0.25, radius: 4 };

export const MAX_SLOW = 0.75;
/** Share of slow and stun that a boss feels. */
export const BOSS_CONTROL = 0.4;
