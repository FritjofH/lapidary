import { describe, expect, it } from 'vitest';
import { newRoom, Room, type Saved, type World } from '../relay/src/room';
import { Lockstep } from '../src/net/lockstep';
import { PROTOCOL, readMessage, type FromRelay, type Stamped, type ToRelay } from '../src/net/messages';
import { judge } from '../src/net/scores';
import { nextMove } from '../src/sim/bot';
import { readCommand } from '../src/sim/command';
import { fingerprint } from '../src/sim/fingerprint';
import { Game, type Command } from '../src/sim/game';
import { as } from '../src/sim/seats';

const SEED = 7;

/** Uneven, but the same in every run. */
let noise = 1;
const uneven = () => (noise = (noise * 48271) % 2147483647) / 2147483647;

/** The real relay rules and real copies of the game, with a slow and jumpy connection in between. */
class Table implements World {
  readonly players: Player[] = [];
  readonly saved: Saved = newRoom('RUBY-123456', 'coop', 'normal', SEED);
  readonly room = new Room(this.saved, this);
  readonly log: Stamped[] = [];
  running = false;
  again = 0;

  constructor(readonly size: number) {
    for (let i = 0; i < size; i++) this.players.push(new Player(this, i));
    for (const p of this.players) p.enter();
    this.room.handle(this.players[0].key, { t: 'start' });
  }
  send(key: string, m: FromRelay) {
    if (m.t === 'again') this.again++;
    this.players.find((p) => p.key === key && p.here)?.inbox.push(structuredClone(m));
  }
  here() { return new Set(this.players.filter((p) => p.here).map((p) => p.key)); }
  save() {}
  append(m: Stamped) { this.log.push(m); }
  movesFrom(n: number) { return this.log.slice(n); }
  clock(on: boolean) { this.running = on; }
  close() {}

  /** A tenth of a second for everyone. */
  beat() {
    if (this.running) this.room.beat();
    for (const p of this.players) if (p.here) p.live();
  }
  playTo(wave: number) {
    for (let i = 0; i < 60_000 && this.players.some((p) => p.here && !p.over && p.copy.game.state.wave < wave); i++) this.beat();
  }
}

class Player {
  readonly key: string;
  here = true;
  inbox: FromRelay[] = [];
  copy!: Lockstep;
  prints = new Map<number, string>();
  private waiting = 0;

  constructor(private readonly table: Table, readonly seat: number) { this.key = `key-of-player-${seat}-xx`; this.sitDown(); }
  sitDown() {
    this.copy = new Lockstep(() => Game.together(SEED, 'normal', this.table.size, this.seat), {
      moved: (seat) => { if (seat === this.seat) this.waiting = 0; }, tick: (game) => { game.tick(); game.combat!.events.length = 0; },
      send: (m) => { if (m.t === 'rest') this.prints.set(m.wave, m.print); this.say(m); },
    });
    this.waiting = 0;
  }
  enter() { this.here = true; this.table.room.hello({ t: 'hello', v: PROTOCOL, name: `Bot${this.seat}`, key: this.key, spare: false, ...this.copy.progress }, false); }
  leave() { this.here = false; this.inbox = []; this.table.room.gone(this.key); }
  /** Goes through text, as on a real connection. */
  say(m: ToRelay) { const read = readMessage(JSON.stringify(m)); expect(read).not.toBeNull(); this.table.room.handle(this.key, read as Exclude<ToRelay, { t: 'hello' }>); }
  get over() { return ['won', 'lost'].includes(this.copy.game.state.phase); }

  live() {
    // Late now and then, and then everything at once.
    if (uneven() < 0.7) for (const m of this.inbox.splice(0)) this.hear(m);
    this.copy.advance(0.1 * (0.5 + uneven()), 1);
    if (this.waiting-- > 0) return;
    const { game } = this.copy, move = as(game.state, this.seat, () => (game.state.seats![this.seat].go ? null : nextMove(game, 'planner')));
    if (move) { this.waiting = 20; this.say({ t: 'move', move: { ...move } }); }
  }
  private hear(m: FromRelay) {
    if (m.t === 'moves') expect(this.copy.hear(m.list, m.tick)).toBe(true);
    if (m.t === 'tick') this.copy.clock(m.tick);
    if (m.t === 'again') this.copy.rebuild();
  }
}

/** Every wave that was compared looked the same everywhere. */
function expectSame(table: Table, waves: number) {
  const [first, ...others] = table.players.map((p) => p.prints);
  expect(first.size).toBeGreaterThanOrEqual(waves);
  for (const o of others) for (const [wave, print] of o) expect([wave, print]).toEqual([wave, first.get(wave)]);
}

describe('a game together over the relay', () => {
  it.each([2, 3, 4])('stays the same for %i players on an uneven connection', (size) => {
    const table = new Table(size);
    table.playTo(9);
    expectSame(table, 7);
    expect(table.again).toBe(0);
  });
  it('lets a player come back after a reload in the middle of a wave, and catch up', () => {
    const table = new Table(2), [a, b] = table.players;
    table.playTo(4);
    while (a.copy.game.state.phase !== 'wave') table.beat();
    b.leave();
    for (let i = 0; i < 30; i++) table.beat();
    b.sitDown(); b.enter();
    table.playTo(7);
    expectSame(table, 5);
    expect(table.again).toBe(0);
  });
  it('goes on without a player, who can return waves later', () => {
    const table = new Table(3), [a, , c] = table.players;
    table.playTo(3);
    c.leave();
    for (let i = 0; i < 20_000 && a.copy.game.state.wave < 6; i++) {
      if (i % 50 === 0 && a.copy.game.state.phase !== 'wave' && !a.copy.game.state.seats![2].go) a.say({ t: 'skip', seat: 2 });
      table.beat();
    }
    expect(a.copy.game.state.wave).toBe(6);
    c.enter();
    table.playTo(8);
    expectSame(table, 6);
  });
  it('goes on by itself when a player leaves for good, and scores what the team reached', () => {
    const table = new Table(3), [a, b, c] = table.players;
    table.playTo(4);
    b.say({ t: 'leave' }); b.leave();
    for (let i = 0; i < 40_000 && a.copy.game.state.wave < 7; i++) table.beat();
    expect([a.copy.game.state.wave, c.copy.game.state.wave]).toEqual([7, 7]);
    expect(a.prints.get(6)).toBe(c.prints.get(6));
    expect(table.again).toBe(0);
    expect(judge(() => Game.together(SEED, 'normal', 3), table.log, table.saved.tick)!.row).toMatchObject({ won: false, wave: 7 });
  });
  it('repairs a copy that went wrong', () => {
    const table = new Table(3), [a, b] = table.players;
    table.playTo(3);
    b.copy.game.state.gold += 5;
    table.playTo(6);
    expect(table.again).toBe(1);
    expect(b.prints.get(5)).toBe(a.prints.get(5));
  });
});

describe('moves from other computers', () => {
  it.each([
    { type: 'place', x: 1.5, y: 2 }, { type: 'place', x: -1, y: 2 }, { type: 'place', x: '1', y: 2 }, { type: 'constructor' }, { type: 'merge', id: 1, count: 3 },
    { type: 'wish', target: '__proto__' }, { type: 'slate', slate: 'toString', x: 1, y: 1 }, { type: 'combine', id: 1, recipe: 1e6 }, { type: 'keep' }, { type: 'give', seat: 9, gold: 1 }, { type: 'give', seat: 1, gold: -5 }, { type: 'give', seat: 1, gold: 0.5 },
  ])('are thrown away when they make no sense: %o', (move) => expect(readCommand(move)).toBeNull());
  it('lose whatever does not belong', () => {
    expect(readCommand({ type: 'keep', id: 3, extra: 'x' })).toEqual({ type: 'keep', id: 3 } satisfies Command);
  });
  it('look the same as the moves of the game itself', () => {
    const game = new Game(4);
    for (let i = 0; i < 12; i++) { const move = nextMove(game, 'planner'); if (move) { expect(readCommand({ ...move })).toEqual(move); game.dispatch(move); } }
    expect(fingerprint(game.state)).toMatch(/^[0-9a-f]{8}$/);
  });
});
