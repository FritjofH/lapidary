import { taped, type Tape } from './net/scores';
import { clearTape, readTape, writeTape, type Slot } from './save';
import { fingerprint } from './sim/fingerprint';
import type { Command, Game } from './sim/game';
import { isBuilding } from './sim/round';
import type { GameState } from './sim/state';

/** Loading a save can change the order of its fields, which says nothing about the game. */
const printOf = (s: GameState) => fingerprint(Object.fromEntries(Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1))) as unknown as GameState);

/** Remembers every move of a game, so that the toplist can play it again. */
export class Recorder {
  private constructor(private readonly slot: Slot, readonly tape: Tape) {}

  /** For a new game. */
  static fresh(slot: Slot) { return new Recorder(slot, { ticks: 0, moves: [] }); }

  /** For a game from a save. Null when its moves are not known, such as for one that began before there was a toplist. */
  static resume(slot: Slot, { state }: Game): Recorder | null {
    const stored = readTape(slot);
    return stored?.print === printOf(state) ? new Recorder(slot, stored.tape) : null;
  }

  move(c: Command) { this.tape.moves.push(taped(this.tape.ticks, c)); }
  tick() { this.tape.ticks++; }
  /** Together with the save itself, which is never made during a wave. */
  save({ state }: Game) { if (isBuilding(state)) writeTape(this.slot, { print: printOf(state), tape: this.tape }); }
  clear() { clearTape(this.slot); }
}
