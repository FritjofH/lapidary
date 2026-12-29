import { history, type Played } from './history';
import { dailySeed } from './sim/dailySeed';
import { Game } from './sim/game';

/** Today where the player is, such as 2026-12-29. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Always on Normal, so that results can be compared. */
export function dailyGame(date: string): Game {
  const game = Game.begin(dailySeed(date), 'normal');
  game.state.daily = date;
  return game;
}

/** Finished tries at the daily game of a date, the first one first. */
export const tries = (date: string, games: Played[] = history()): Played[] => games.filter((g) => g.daily === date);

/** The dates that were played, the latest first. */
export const playedDays = (games: Played[] = history()): string[] => [...new Set(games.flatMap((g) => g.daily ?? []))].sort().reverse();
