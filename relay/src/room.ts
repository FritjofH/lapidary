import { MOST_PLAYERS, PROTOCOL, type FromRelay, type Hello, type Mode, type RoomInfo, type Score, type Stamped, type ToRelay } from '../../src/net/messages';
import type { Difficulty } from '../../src/data/difficulty';

/** Game ticks in a second, and how often the clock sends them. */
const TICKS = 30, BEAT = 0.1;

interface Seat { key: string; name: string; score: Score | null }
/** What has to survive when nobody has said anything for a while and the relay sleeps. */
export interface Saved {
  code: string; mode: Mode; difficulty: Difficulty; seed: number; started: boolean; seats: Seat[]; speed: number; paused: boolean;
  tick: number; moves: number;
  /** The wave that runs, or 0, and the last one that everybody finished. */
  fighting: number; finished: number;
  /** Fingerprints after the running wave, by player. */
  prints: Record<string, string>;
}

/** What a room needs from the outside. */
export interface World {
  send(key: string, message: FromRelay): void;
  here(): Set<string>;
  save(room: Saved): void;
  append(move: Stamped): void;
  movesFrom(n: number): Stamped[];
  /** Starts or stops the calls to `beat`. */
  clock(on: boolean): void;
}

export const newRoom = (code: string, mode: Mode, difficulty: Difficulty, seed: number): Saved =>
  ({ code, mode, difficulty, seed, started: false, seats: [], speed: 1, paused: false, tick: 0, moves: 0, fighting: 0, finished: 0, prints: {} });

/** The rules of a room: who is in it, and in what order things happen. It knows nothing about the game itself. */
export class Room {
  constructor(private readonly s: Saved, private readonly world: World) {}

  /** Lets a player in, or back in. Returns why not, or null. */
  hello({ v, name, key, moves, tick }: Hello): string | null {
    const known = this.s.seats.some((p) => p.key === key), refused = known ? null : this.refusal(name);
    if (v !== PROTOCOL) return 'You have different versions of the game. Reload the page, both of you.';
    if (refused) return refused;
    if (!known) this.s.seats.push({ key, name, score: null });
    // The relay may have slept through a wave. Then the players know better how far the game got.
    this.s.tick = Math.max(this.s.tick, moves <= this.s.moves ? tick : 0);
    this.world.save(this.s);
    this.tellRoom();
    if (this.s.mode === 'coop' && this.s.started) this.world.send(key, { t: 'moves', list: this.world.movesFrom(moves), tick: this.s.tick });
    this.setClock();
    return null;
  }

  private refusal(name: string): string | null {
    if (this.s.started) return 'This game has already started.';
    if (this.s.seats.length >= MOST_PLAYERS) return 'This room is full.';
    return this.s.seats.some((p) => p.name.toLowerCase() === name.toLowerCase()) ? 'Somebody in this room already has that name.' : null;
  }

  handle(key: string, m: ToRelay) {
    const seat = this.s.seats.findIndex((p) => p.key === key);
    if (seat < 0) return;
    switch (m.t) {
      case 'start': this.start(seat); break;
      case 'move': this.move(seat, m); break;
      case 'score': this.score(seat, m.score); break;
      case 'pace': this.pace(m); break;
      case 'running': this.running(m.wave); break;
      case 'rest': this.rest(key, m); break;
      case 'leave': this.gone(key); break;
    }
  }

  private start(seat: number) {
    if (this.s.started || seat !== 0 || this.s.seats.length < 2) return;
    this.s.started = true;
    this.changed();
  }

  private move(seat: number, { move }: Extract<ToRelay, { t: 'move' }>) {
    if (!this.s.started || this.s.mode !== 'coop') return;
    const stamped: Stamped = { n: this.s.moves++, tick: this.s.tick, seat, move };
    this.world.append(stamped);
    this.world.save(this.s);
    this.tell({ t: 'moves', list: [stamped], tick: this.s.tick });
  }

  private score(seat: number, score: Score) {
    if (!this.s.started) return;
    this.s.seats[seat].score = score;
    this.changed();
  }

  private pace({ speed, paused }: Extract<ToRelay, { t: 'pace' }>) {
    if (this.s.mode !== 'coop') return;
    Object.assign(this.s, { speed, paused });
    this.changed();
    this.setClock();
  }

  private running(wave: number) {
    if (this.s.mode !== 'coop' || !this.s.started || wave <= Math.max(this.s.finished, this.s.fighting)) return;
    Object.assign(this.s, { fighting: wave, prints: {} });
    this.world.save(this.s);
    this.setClock();
  }

  private rest(key: string, { wave, print }: Extract<ToRelay, { t: 'rest' }>) {
    if (wave !== this.s.fighting || wave === 0) return;
    this.s.prints[key] = print;
    this.settle();
  }

  /** The wave is over once it is over for everybody who is here. */
  private settle() {
    const here = this.world.here(), { prints, fighting } = this.s, players = this.s.seats.filter((p) => here.has(p.key));
    if (fighting === 0 || players.length === 0 || !players.every((p) => p.key in prints)) return;
    for (const key of strays(players.map((p) => p.key), prints)) this.world.send(key, { t: 'again' });
    Object.assign(this.s, { fighting: 0, finished: fighting, prints: {} });
    this.world.save(this.s);
    this.setClock();
  }

  /** A player left or lost the connection. Before the start that frees the seat. */
  gone(key: string) {
    if (!this.s.started) this.s.seats = this.s.seats.filter((p) => p.key !== key);
    this.changed();
    this.settle();
    this.setClock();
  }

  /** The shared clock. It only runs during a wave, so that a room at rest costs nothing. */
  beat() {
    this.s.tick += Math.round(TICKS * BEAT * this.s.speed);
    this.tell({ t: 'tick', tick: this.s.tick });
  }

  private setClock() { this.world.clock(this.s.fighting > 0 && !this.s.paused && this.world.here().size > 0); }

  private changed() {
    this.world.save(this.s);
    this.tellRoom();
  }

  private tell(message: FromRelay) { for (const p of this.s.seats) this.world.send(p.key, message); }

  private tellRoom() {
    const { code, mode, difficulty, seed, started, speed, paused, seats } = this.s, here = this.world.here();
    const players = seats.map((p, seat) => ({ seat, name: p.name, here: here.has(p.key), score: p.score }));
    const room: RoomInfo = { code, mode, difficulty, seed, started, speed, paused, players };
    seats.forEach((p, you) => this.world.send(p.key, { t: 'room', room, you }));
  }
}

export const BEAT_MS = BEAT * 1000;

/** The players whose game differs from that of most others. In a tie nobody knows who is right, so that is everyone. */
function strays(keys: string[], prints: Record<string, string>): string[] {
  const votes = new Map<string, number>();
  for (const k of keys) votes.set(prints[k], (votes.get(prints[k]) ?? 0) + 1);
  if (votes.size === 1) return [];
  const most = Math.max(...votes.values()), leaders = [...votes].filter(([, n]) => n === most).map(([print]) => print);
  return leaders.length > 1 ? keys : keys.filter((k) => prints[k] !== leaders[0]);
}
