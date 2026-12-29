export type Difficulty = 'easy' | 'normal' | 'hard' | 'extreme';

interface Rules {
  name: string;
  hint: string;
  hp: number;
  /** Added to every creature's armour. */
  armor: number;
  /** Speed of ground creatures from `HASTE_FROM` on. */
  haste: number;
}

export const HASTE_FROM = 17;
/** Easiest first. */
export const DIFFICULTIES: Record<Difficulty, Rules> = {
  easy: { name: 'Easy', hint: 'Creatures have less health. Good for learning the recipes.', hp: 0.7, armor: 0, haste: 1 },
  normal: { name: 'Normal', hint: 'The game as it was meant to be.', hp: 1, armor: 0, haste: 1 },
  hard: { name: 'Hard', hint: 'More health and thicker armour.', hp: 1.35, armor: 4, haste: 1 },
  extreme: { name: 'Extreme', hint: `Thicker still, and faster on the ground from wave ${HASTE_FROM}.`, hp: 1.5, armor: 6, haste: 1.2 },
};
export const DIFFICULTY_ORDER = Object.keys(DIFFICULTIES) as Difficulty[];
