import { history, type Played } from './history';
import { Game } from './sim/game';

/** Today where the player is, such as 2026-12-29. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** FNV-1a: every date gives a seed of its own, the same one for everybody. */
const seedOf = (date: string) => [...`lapidary ${date}`].reduce((hash, c) => Math.imul(hash ^ c.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5);

/** Always on Normal, so that results can be compared. */
export function dailyGame(date: string): Game {
  const game = Game.begin(seedOf(date), 'normal');
  game.state.daily = date;
  return game;
}

/** Finished tries at the daily game of a date, the first one first. */
export const tries = (date: string, games: Played[] = history()): Played[] => games.filter((g) => g.daily === date);

/** The dates that were played, the latest first. */
export const playedDays = (games: Played[] = history()): string[] => [...new Set(games.flatMap((g) => g.daily ?? []))].sort().reverse();
