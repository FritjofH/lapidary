import { LEFT, MOST_PLAYERS, PROTOCOL, SKIP, type FromRelay, type Hello, type Mode, type RoomInfo, type Score, type Stamped, type ToRelay } from '../../src/net/messages';
import { arrival, RAID, raidRefusal, type Attack } from '../../src/net/raid';
import type { Difficulty } from '../../src/data/difficulty';

/** Game ticks in a second, and how often the clock sends them. */
const TICKS = 30, BEAT = 0.1;
/** Limits that no honest game comes near: a whole game has about 400 moves, and a long wave takes a few minutes. */
const MOST_MOVES = 5000, LONGEST_WAVE = 20 * 60 * TICKS, LONGEST_CLOCK = 6 * 60 * 60;
/** Seconds between two times that the clock is saved, and how many ticks can pass in between at the highest speed. */
const SAVE_EVERY = 5, SLACK = SAVE_EVERY * 2 * TICKS * 8;

type Of<K extends ToRelay['t']> = Extract<ToRelay, { t: K }>;
/** The secret by which the relay knows a player. Others never see it. */
type Key = string;
/** Place at the table, from 0. The first one leads. */
type SeatNo = number;
interface Seat { key: Key; name: string; score: Score | null; left?: boolean }
/** What has to survive when nobody has said anything for a while and the relay sleeps. */
export interface Saved {
  code: string; mode: Mode; difficulty: Difficulty; seed: number; attacks: boolean; started: boolean; seats: Seat[]; speed: number; paused: boolean;
  tick: number; moves: number;
  /** The tick at which the running wave began, and how many seconds the clock ran in all. */
  waveFrom: number; clocked: number;
  /** Keys of players who were shown the door. */
  removed: string[];
  /** The wave that runs, or 0, and the last one that everybody finished. */
  fighting: number; finished: number;
  /** Fingerprints after the running wave, by player. */
  prints: Record<string, string>;
}

/** What a room needs from the outside. */
export interface World {
  send(key: Key, message: FromRelay): void;
  here(): Set<string>;
  save(room: Saved): void;
  append(move: Stamped): void;
  movesFrom(n: number): Stamped[];
  /** Starts or stops the calls to `beat`. */
  clock(on: boolean): void;
  /** Ends the connection of a player. */
  close(key: Key): void;
}

/** What the one who creates a room decides. */
export interface RoomChoice { mode: Mode; difficulty: Difficulty; attacks?: boolean }

export const newRoom = (code: string, { mode, difficulty, attacks }: RoomChoice, seed: number): Saved =>
  ({ code, mode, difficulty, seed, attacks: mode === 'vs' && attacks === true, started: false, seats: [], speed: 1, paused: false, tick: 0, moves: 0, waveFrom: 0, clocked: 0, removed: [], fighting: 0, finished: 0, prints: {} });

/** A room as it was saved, brought up to date by the last move: that one is written at once, and the room only now and then. */
export const wake = (saved: Saved, last: Stamped | undefined): Saved =>
  (last ? { ...saved, moves: last.n + 1, tick: Math.max(saved.tick, last.tick) } : saved);

/** The rules of a room: who is in it, and in what order things happen. It knows nothing about the game itself. */
export class Room {
  constructor(private readonly s: Saved, private readonly world: World) {}

  /** Lets a player in, or back in. `sitting` tells that this seat is in use. Returns why not, or null. */
  hello(m: Hello, sitting: boolean): string | null {
    const known = this.s.seats.some((p) => p.key === m.key), refused = this.refusal(m, known, sitting);
    if (refused) return refused;
    if (known) this.catchUp(m.tick);
    else this.s.seats.push({ key: m.key, name: m.name, score: null });
    this.changed();
    if (this.building || this.attacking) this.world.send(m.key, { t: 'moves', list: this.world.movesFrom(m.moves), tick: this.s.tick });
    this.setClock();
    return null;
  }

  private refusal({ v, name, key, spare }: Hello, known: boolean, sitting: boolean): string | null {
    if (v !== PROTOCOL) return 'You have different versions of the game. Reload the page, both of you.';
    if (this.s.seats.some((p) => p.key === key && p.left)) return 'You left this game.';
    if (known) return spare && sitting ? 'Somebody already sits there.' : null;
    const { removed, started, seats } = this.s, same = seats.some((p) => p.name.toLowerCase() === name.toLowerCase());
    const reasons: [boolean, string][] = [
      [removed.includes(key), 'You were removed from this room.'], [started, 'This game has already started.'],
      [seats.length >= MOST_PLAYERS, 'This room is full.'], [same, 'Somebody in this room already has that name.'],
    ];
    return reasons.find(([applies]) => applies)?.[1] ?? null;
  }

  /** The relay may have been restarted during a wave. Then the players know better how far the game got, within reason. */
  private catchUp(tick: number) {
    if (this.s.fighting > 0) this.s.tick = Math.max(this.s.tick, Math.min(tick, this.s.tick + SLACK));
  }

  private readonly acts: { [K in Exclude<ToRelay['t'], 'hello'>]: (seat: SeatNo, m: Of<K>) => void } = {
    start: (seat) => { if (seat === 0) this.start(); },
    remove: (seat, m) => { if (seat === 0) this.remove(m); },
    move: (seat, m) => { if (this.building) this.move(seat, m); },
    skip: (_, m) => { if (this.building) this.skip(m); },
    score: (seat, m) => { if (this.s.started) this.score(seat, m); },
    pace: (_, m) => { if (this.building) this.pace(m); },
    running: (_, m) => { if (this.building) this.running(m); },
    rest: (seat, m) => this.rest(seat, m),
    point: (seat, m) => { if (this.building) this.tellOthers(seat, { ...m, seat }); },
    ping: (seat, m) => { if (this.building) this.tellOthers(seat, { ...m, seat }); },
    raid: (seat, m) => { if (this.attacking) this.raid(seat, m); },
    leave: (seat) => this.leave(seat),
  };

  /** What the toplist has to know about a game, for one who played it. A race with attacks is not about how well somebody builds. */
  ticket(key: Key) {
    const player = this.s.seats.find((p) => p.key === key), { mode, seed, difficulty, tick, started, seats } = this.s;
    return player && started && !this.s.attacks ? { mode, seed, difficulty, tick, name: player.name, players: seats.map((p) => p.name), moves: this.world.movesFrom(0) } : null;
  }

  handle(key: Key, m: Exclude<ToRelay, Hello>) {
    const seat = this.s.seats.findIndex((p) => p.key === key);
    if (seat >= 0 && !this.s.seats[seat].left) (this.acts[m.t] as (seat: SeatNo, m: ToRelay) => void)(seat, m);
  }

  /** Players who are connected, and did not leave. */
  private here() {
    const connected = this.world.here();
    return new Set(this.s.seats.filter((p) => !p.left && connected.has(p.key)).map((p) => p.key));
  }

  /** Only a game together has moves and a clock to share. */
  private get building() { return this.s.started && this.s.mode === 'coop'; }

  /** A race in which players can attack each other. */
  private get attacking() { return this.s.started && this.s.attacks; }

  private start() {
    if (this.s.seats.length < 2) return;
    this.s.started = true;
    this.changed();
  }

  private remove({ seat }: Of<'remove'>) {
    const player = seat > 0 && !this.s.started ? this.s.seats[seat] : undefined;
    if (!player) return;
    this.s.removed.push(player.key);
    this.world.close(player.key);
    this.gone(player.key);
  }

  private skip({ seat }: Of<'skip'>) {
    const player = this.s.seats[seat];
    if (player?.left === true) return;
    if (player && !this.here().has(player.key)) this.move(seat, { move: { type: SKIP } });
  }

  private move(seat: SeatNo, { move }: Pick<Of<'move'>, 'move'>) {
    if (this.s.moves >= MOST_MOVES) return;
    const stamped: Stamped = { n: this.s.moves++, tick: this.s.tick, seat, move };
    this.world.append(stamped);
    this.tell({ t: 'moves', list: [stamped], tick: this.s.tick });
  }

  /** For good, once the game runs. For the game itself that is a move like any other, so that it happens everywhere at the same tick. */
  private leave(seat: SeatNo) {
    const player = this.s.seats[seat];
    if (this.building) this.move(seat, { move: { type: LEFT } });
    if (this.s.started) player.left = true;
    this.gone(player.key);
  }

  /** The relay cannot see anybody's gold: the page of the attacker pays. The limits hold for everyone. */
  private raid(seat: SeatNo, { to, pack }: Of<'raid'>) {
    const players = this.s.seats.map((p) => ({ left: p.left === true, score: p.score }));
    if (raidRefusal(players, this.world.movesFrom(0), seat, to) !== null) return;
    const move: Attack = { type: RAID, to, pack, wave: arrival(players[to]) };
    this.move(seat, { move });
  }

  /** Only passed on: nobody needs to know later where somebody pointed. */
  private tellOthers(seat: SeatNo, message: FromRelay) {
    this.s.seats.forEach((p, i) => { if (i !== seat) this.world.send(p.key, message); });
  }

  private score(seat: SeatNo, { score }: Of<'score'>) {
    const player = this.s.seats[seat], old = player.score;
    player.score = score;
    // Writing is what the free plan has least of, and the next score is only a second away.
    if (old?.wave !== score.wave || old.state !== score.state) this.world.save(this.s);
    this.tellRoom();
  }

  private pace({ speed, paused }: Of<'pace'>) {
    Object.assign(this.s, { speed, paused });
    this.changed();
    this.setClock();
  }

  private running({ wave }: Of<'running'>) {
    if (wave <= Math.max(this.s.finished, this.s.fighting)) return;
    Object.assign(this.s, { fighting: wave, waveFrom: this.s.tick, prints: {} });
    this.world.save(this.s);
    this.setClock();
  }

  private rest(seat: SeatNo, { wave, print }: Of<'rest'>) {
    if (wave !== this.s.fighting) return;
    this.s.prints[this.s.seats[seat].key] = print;
    this.settle();
  }

  /** The wave is over once it is over for everybody who is here. */
  private settle() {
    const here = this.here(), { prints, fighting } = this.s, players = this.s.seats.filter((p) => here.has(p.key));
    const waiting = players.length === 0 || players.some((p) => !(p.key in prints));
    if (fighting === 0 || waiting) return;
    for (const key of strays(players.map((p) => p.key), prints)) this.world.send(key, { t: 'again' });
    Object.assign(this.s, { fighting: 0, finished: fighting, prints: {} });
    this.world.save(this.s);
    this.setClock();
  }

  /** A player left or lost the connection. Before the start that frees the seat. */
  gone(key: Key) {
    if (!this.s.started) this.s.seats = this.s.seats.filter((p) => p.key !== key);
    this.changed();
    this.settle();
    this.setClock();
  }

  /** The shared clock. It only runs during a wave, so that a room at rest costs nothing. */
  beat() {
    this.s.tick += Math.round(TICKS * BEAT * this.s.speed);
    this.s.clocked += BEAT;
    if (Math.round(this.s.clocked / BEAT) % (SAVE_EVERY / BEAT) === 0) this.world.save(this.s);
    this.tell({ t: 'tick', tick: this.s.tick });
    this.setClock();
  }

  private setClock() { this.world.clock(this.s.fighting > 0 && !this.s.paused && !this.wornOut() && this.here().size > 0); }

  /** Somebody keeps the clock running for its own sake, which would eat the free hours of everyone else. */
  private wornOut() { return this.s.tick - this.s.waveFrom > LONGEST_WAVE || this.s.clocked > LONGEST_CLOCK; }

  private changed() {
    this.world.save(this.s);
    this.tellRoom();
  }

  private tell(message: FromRelay) { for (const p of this.s.seats) this.world.send(p.key, message); }

  private tellRoom() {
    const { code, mode, difficulty, seed, attacks, started, speed, paused, seats } = this.s, here = this.here();
    const players = seats.map((p, seat) => ({ seat, name: p.name, here: here.has(p.key), left: p.left === true, score: p.score }));
    const room: RoomInfo = { code, mode, difficulty, seed, attacks, started, speed, paused, players };
    seats.forEach((p, you) => this.world.send(p.key, { t: 'room', room, you }));
  }
}

export const BEAT_MS = BEAT * 1000;

/** The players whose game differs from that of most others. In a tie nobody knows who is right, so that is everyone. */
function strays(keys: Key[], prints: Record<string, string>): string[] {
  const votes = new Map<string, number>();
  for (const k of keys) votes.set(prints[k], (votes.get(prints[k]) ?? 0) + 1);
  if (votes.size === 1) return [];
  const most = Math.max(...votes.values()), leaders = [...votes].filter(([, n]) => n === most).map(([print]) => print);
  return leaders.length > 1 ? keys : keys.filter((k) => prints[k] !== leaders[0]);
}
