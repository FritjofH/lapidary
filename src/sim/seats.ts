import { GEMS_PER_ROUND } from '../data/balance';
import { petrify } from './cells';
import { perksOf } from './relics';
import type { GameState, Phase, Seat, Tower } from './state';

/**
 * In a game together everybody has a round of their own: gems, scraps, a wish and a phase, and also their own gold and odds. The state always holds those of
 * the player who sits (`at`), just as in a game alone, and `seats` keeps the rest. So all other rules need not know about it.
 */
export function openSeats(s: GameState, players: number) {
  s.at = 0;
  s.seats = Array.from({ length: players }, () => ({ phase: s.phase, scraps: [], wish: null, gold: s.gold, level: s.level, go: false, left: false }));
}

/** How many play, without those who left. */
export const players = (s: GameState) => Math.max(1, s.seats?.filter((seat) => !seat.left).length ?? 1);
export const sitsHere = (s: GameState, seat: number) => s.seats?.[seat]?.left === false;
export const gemsPerRound = (s: GameState) => GEMS_PER_ROUND[players(s) - 1] + perksOf(s).gems;

/** Gems of this round that belong to the player who sits. */
export const isOwn = (s: GameState, t: Tower) => t.fresh && (t.owner ?? 0) === (s.at ?? 0);
export const ownGems = (s: GameState) => s.towers.filter((t) => isOwn(s, t));

const put = ({ phase, scraps, wish, gold, level, undone }: GameState): Omit<Seat, 'go' | 'left'> => ({ phase, scraps, wish, gold, level, undone });

/** Everybody's round, with that of the player who sits up to date. */
export const allSeats = (s: GameState): Seat[] => (s.seats ?? []).map((seat, i) => (i === s.at ? { ...seat, ...put(s) } : seat));

/** Another player takes the place in front of the board. */
export function sit(s: GameState, at: number) {
  if (!s.seats || at === s.at) return;
  Object.assign(s.seats[s.at!], put(s));
  const { phase, scraps, wish, gold, level, undone } = s.seats[at];
  Object.assign(s, { at, phase, scraps, wish, gold, level, undone });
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

/** The player who sits is ready for the wave. */
export function setReady(s: GameState) { if (s.seats) s.seats[s.at!].go = true; }
/** Never when nobody is left at all. */
export const everyoneIsReady = (s: GameState) => !s.seats || (s.seats.some((seat) => !seat.left) && s.seats.every((seat) => seat.go || seat.left));

/** Gold for everybody alike, whoever's tower it was. */
export function earn(s: GameState, gold: number) {
  s.gold += gold;
  s.seats?.forEach((seat, i) => { if (i !== s.at && !seat.left) seat.gold += gold; });
}

/** Hands gold to another player. */
export function give(s: GameState, to: number, gold: number): string | null {
  if (to === s.at || !sitsHere(s, to)) return 'There is nobody to give it to.';
  if (s.gold < gold) return 'You do not have that much gold.';
  s.gold -= gold;
  s.seats![to].gold += gold;
  return null;
}

/** The player who sits leaves for good, and what they had is shared by the others. */
export function standUp(s: GameState) {
  s.seats![s.at!].left = true;
  const share = Math.floor(s.gold / players(s));
  s.gold = 0;
  s.seats!.forEach((seat, i) => { if (i !== s.at && !seat.left) seat.gold += share; });
}

/** Ends the round of a player who is away: the first gem stays, and the others turn to stone. */
export function finishRound(s: GameState) {
  const [kept, ...rest] = ownGems(s);
  if (kept) { kept.fresh = false; delete kept.owner; }
  petrify(s, rest);
  Object.assign(s, { phase: 'ready', wish: null });
}
