import { GEMS_PER_ROUND } from '../data/balance';
import { petrify } from './cells';
import type { GameState, Phase, Seat, Tower } from './state';

/**
 * In a game together everybody has a round of their own: gems, scraps, a wish and a phase. The state always holds those of
 * the player who sits (`at`), just as in a game alone, and `seats` keeps the rest. So all other rules need not know about it.
 */
export function openSeats(s: GameState, players: number) {
  s.at = 0;
  s.seats = Array.from({ length: players }, () => ({ phase: s.phase, scraps: [], wish: null, go: false }));
}

export const players = (s: GameState) => s.seats?.length ?? 1;
export const gemsPerRound = (s: GameState) => GEMS_PER_ROUND[players(s) - 1];

/** Gems of this round that belong to the player who sits. */
export const isOwn = (s: GameState, t: Tower) => t.fresh && (t.owner ?? 0) === (s.at ?? 0);
export const ownGems = (s: GameState) => s.towers.filter((t) => isOwn(s, t));

const put = (s: GameState): Omit<Seat, 'go'> => ({ phase: s.phase, scraps: s.scraps, wish: s.wish });

/** Everybody's round, with that of the player who sits up to date. */
export const allSeats = (s: GameState): Seat[] => (s.seats ?? []).map((seat, i) => (i === s.at ? { ...seat, ...put(s) } : seat));

/** Another player takes the place in front of the board. */
export function sit(s: GameState, at: number) {
  if (!s.seats || at === s.at) return;
  Object.assign(s.seats[s.at!], put(s));
  const { phase, scraps, wish } = s.seats[at];
  Object.assign(s, { at, phase, scraps, wish });
}

/** Does something in the name of a player, and then gives the place back. */
export function as<T>(s: GameState, seat: number, run: () => T): T {
  const before = s.at ?? 0;
  sit(s, seat);
  try { return run(); } finally { sit(s, before); }
}

/** A phase for all at once: a wave begins or ends. */
export function setPhase(s: GameState, phase: Phase) {
  s.phase = phase;
  for (const seat of s.seats ?? []) Object.assign(seat, { phase, go: false });
}

/** A new wave leaves no scraps behind. */
export function clearScraps(s: GameState) {
  s.scraps = [];
  for (const seat of s.seats ?? []) seat.scraps = [];
}

/** The player who sits is done. True once everybody is. */
export function everyoneGoes(s: GameState): boolean {
  if (!s.seats) return true;
  s.seats[s.at!].go = true;
  return s.seats.every((seat) => seat.go);
}

/** Ends the round of a player who is away: the first gem stays, and the others turn to stone. */
export function finishRound(s: GameState) {
  const [kept, ...rest] = ownGems(s);
  if (kept) { kept.fresh = false; delete kept.owner; }
  petrify(s, rest);
  Object.assign(s, { phase: 'ready', wish: null });
}
