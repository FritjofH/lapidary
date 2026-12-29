import { taped, type Tape } from './net/scores';
import { readTape, saveGame, writeTape, type Slot } from './save';
import { fingerprint } from './sim/fingerprint';
import type { Command, Game } from './sim/game';
import { isBuilding } from './sim/round';
import type { GameState } from './sim/state';

/** Loading a save can change the order of its fields, which says nothing about the game. */
const printOf = (s: GameState) => fingerprint(Object.fromEntries(Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1))) as unknown as GameState);

/** Stores a game in its own place, with every move, so that the toplist can play it again. */
export class Recorder {
  /** The tape is null when the moves are not known, such as for a game that began before there was a toplist. */
  private constructor(private readonly slot: Slot, readonly tape: Tape | null) {}

  /** For a new game. */
  static fresh(slot: Slot) { return new Recorder(slot, { ticks: 0, moves: [] }); }

  /** For a game from a save. */
  static resume(slot: Slot, { state }: Game) {
    const stored = readTape(slot);
    return new Recorder(slot, stored?.print === printOf(state) ? stored.tape : null);
  }

  move(c: Command) { this.tape?.moves.push(taped(this.tape.ticks, c)); }
  tick() { if (this.tape) this.tape.ticks++; }
  /** Between waves only: a game goes on from the start of the wave it was left in. */
  save({ state }: Game) {
    if (!isBuilding(state)) return;
    saveGame(state, this.slot);
    if (this.tape) writeTape(this.slot, { print: printOf(state), tape: this.tape });
  }
}
