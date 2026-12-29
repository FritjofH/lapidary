import { TICK } from '../data/balance';
import { readCommand } from '../sim/command';
import { fingerprint } from '../sim/fingerprint';
import type { Command, Game } from '../sim/game';
import { LEFT, SKIP, type Stamped, type ToRelay } from './messages';

/** Ticks to stay behind the shared clock at normal speed, so that late news does not make the game stutter. */
const BUFFER = 4;
/** This many seconds behind, the game runs as fast as it can until it has caught up. */
const FAR_BEHIND = 3;
/** Milliseconds of a frame to spend on catching up. */
const BUDGET = 14;
/** With more moves than this still to come, the end of a wave is old news. */
const OLD = 30;

/** What the relay says about a player: the round goes on without them, or the whole game. */
export type Absence = typeof SKIP | typeof LEFT;
const BY_RELAY: Record<string, (game: Game, seat: number) => string | null> = Object.assign(Object.create(null), {
  [SKIP]: (game: Game, seat: number) => game.skip(seat), [LEFT]: (game: Game, seat: number) => game.leave(seat),
});

export interface Watcher {
  /** A move was carried out, or refused. `quiet` while the game is catching up. */
  moved(seat: number, c: Command | Absence, error: string | null, quiet: boolean): void;
  /** Runs one tick of the game. */
  tick(game: Game, quiet: boolean): void;
  send(m: ToRelay): void;
}

/** One copy of a game together. Every copy carries out the same moves at the same ticks, and so stays the same. */
export class Lockstep {
  game: Game;
  /** All moves so far, and how many of them were carried out. */
  private log: Stamped[] = [];
  private done = 0;
  private tick = 0;
  /** The shared clock: nothing before this tick can change any more. */
  private limit = 0;
  private debt = 0;
  private quiet = false;

  constructor(private readonly begin: () => Game, private readonly watch: Watcher) { this.game = begin(); }

  get progress() { return { moves: this.log.length, tick: this.limit }; }
  /** How far the picture is between two ticks. */
  get alpha() { return Math.min(1, this.debt / TICK); }

  /** False when moves are missing in between. */
  hear(list: readonly Stamped[], tick: number): boolean {
    for (const m of list) {
      if (m.n > this.log.length) return false;
      if (m.n === this.log.length) this.log.push(m);
    }
    this.clock(tick);
    return true;
  }
  clock(tick: number) { this.limit = Math.max(this.limit, tick); }

  /** Starts over, from the moves. */
  rebuild() {
    this.game = this.begin();
    this.done = this.tick = this.debt = 0;
  }

  /** Plays on for `dt` seconds, a little faster or slower to stay close behind the shared clock. */
  advance(dt: number, speed: number) {
    const behind = this.limit - this.tick, ticksPerSecond = speed / TICK;
    this.quiet = behind > FAR_BEHIND * ticksPerSecond;
    if (this.quiet) { this.catchUp(performance.now() + BUDGET); return; }
    const pull = (behind - BUFFER * speed) / ticksPerSecond;
    this.debt = Math.min(this.debt + dt * speed * Math.min(1.5, Math.max(0.5, 1 + pull)), TICK * (behind + 1));
    this.flush();
    for (; this.debt >= TICK && this.tick < this.limit; this.debt -= TICK) this.step();
  }

  /** Plays up to the shared clock, or until the time is up. */
  catchUp(until = Infinity) {
    this.flush();
    while (this.tick < this.limit && performance.now() < until) this.step();
    this.debt = 0;
  }

  private step() {
    if (this.game.state.phase === 'wave') this.fight();
    else this.rest();
    this.flush();
  }

  /** Between waves time stands still, so the clock can jump to the next move. */
  private rest() { this.tick = Math.min(this.limit, Math.max(this.tick + 1, this.log[this.done]?.tick ?? this.limit)); }

  private fight() {
    const { state } = this.game, { wave } = state;
    this.watch.tick(this.game, this.quiet);
    this.tick++;
    if (state.phase !== 'wave' && this.log.length - this.done < OLD) this.watch.send({ t: 'rest', wave, print: fingerprint(state) });
  }

  /** Carries out the moves whose time has come. */
  private flush() {
    for (let m = this.log[this.done]; m && m.tick <= this.tick; m = this.log[this.done]) {
      this.done++;
      this.carryOut(m);
    }
  }

  private carryOut({ seat, move }: Stamped) {
    const { game } = this, before = game.state.phase, c = readCommand(move), byRelay = BY_RELAY[move.type];
    if (!c && !byRelay) return;
    const error = c ? game.dispatchAs(seat, c) : byRelay(game, seat);
    this.watch.moved(seat, c ?? (move.type as Absence), error, this.quiet);
    const begins = before !== 'wave' && game.state.phase === 'wave';
    if (begins && this.log.length - this.done < OLD) this.watch.send({ t: 'running', wave: game.state.wave });
  }
}
