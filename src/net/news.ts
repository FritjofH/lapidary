import { SLATES } from '../data/slates';
import { RECIPES, TOWERS } from '../data/towers';
import type { Command } from '../sim/game';

/** Lines about moves of others that spend what is shared, or make something new. */
const NEWS: { [K in Command['type']]?: (c: Extract<Command, { type: K }>) => string } = {
  combine: (c) => `made ${TOWERS[RECIPES[c.recipe].out].name}`,
  upgradeOdds: () => 'upgraded the odds',
  repair: () => 'repaired the vault',
  swap: () => 'swapped two towers',
  slate: (c) => `laid the ${SLATES[c.slate].name}`,
  wish: () => 'made a wish',
  endless: () => 'goes on in endless mode',
};

/** `c` is null when the game goes on without a player. */
export function sayWhatHappened(name: string, c: Command | null): string | null {
  if (!c) return `The game goes on without ${name}.`;
  const news = NEWS[c.type] as ((c: Command) => string) | undefined;
  return news ? `${name} ${news(c)}.` : null;
}
