import { SLATES } from '../data/slates';
import { RECIPES, TOWERS } from '../data/towers';
import type { Command } from '../sim/game';
import type { Absence } from './lockstep';
import { LEFT, type Player } from './messages';

/** Lines about moves of others that matter to all, or make something new. */
const NEWS: { [K in Command['type']]?: (c: Extract<Command, { type: K }>, nameOf: (seat: number) => string) => string } = {
  combine: (c) => `made ${TOWERS[RECIPES[c.recipe].out].name}`,
  repair: () => 'repaired the vault',
  swap: () => 'swapped two towers',
  slate: (c) => `laid the ${SLATES[c.slate].name}`,
  give: (c, nameOf) => `gave ${nameOf(c.seat)} ${c.gold} gold`,
  endless: () => 'goes on in endless mode',
};

export function sayWhatHappened(players: readonly Pick<Player, 'name'>[], you: number, seat: number, c: Command | Absence): string | null {
  const { name } = players[seat];
  if (c === LEFT) return `${name} left the game. You go on against weaker creatures, and share the gold ${name} had.`;
  if (typeof c === 'string') return `The game goes on without ${name}.`;
  const news = NEWS[c.type] as ((c: Command, nameOf: (seat: number) => string) => string) | undefined;
  return news ? `${name} ${news(c, (s) => (s === you ? 'you' : players[s].name))}.` : null;
}

export interface Coming { line: string; kind: 'left' | 'away' | 'back' }
/** Who lost the connection, came back or left between two looks at a room. */
export function comings(before: readonly Player[], now: readonly Player[], you: number): Coming[] {
  return now.flatMap<Coming>((p, i) => {
    const was = before[i];
    if (!was || p.seat === you) return [];
    if (p.left !== was.left) return [{ line: `${p.name} left the game.`, kind: 'left' }];
    if (p.left || p.here === was.here) return [];
    return [p.here ? { line: `${p.name} is back.`, kind: 'back' } : { line: `${p.name} lost the connection.`, kind: 'away' }];
  });
}
