import { beforeEach, describe, expect, it } from 'vitest';
import { newRoom, Room, type Saved, type World } from '../relay/src/room';
import { isName, makeCode, PROTOCOL, readCode, readMessage, type FromRelay, type Mode, type Stamped } from '../src/net/messages';

const key = (name: string) => name.toLowerCase().padEnd(16, 'x');

class Fake implements World {
  readonly here_ = new Set<string>(); readonly got = new Map<string, FromRelay[]>(); readonly log: Stamped[] = [];
  running = false;
  readonly saved: Saved; room: Room;
  constructor(mode: Mode) { this.saved = newRoom('RUBY-1234', mode, 'normal', 7); this.room = new Room(this.saved, this); }
  send(k: string, m: FromRelay) { if (this.here_.has(k)) this.got.set(k, [...(this.got.get(k) ?? []), structuredClone(m)]); }
  here() { return this.here_; }
  save() {}
  append(m: Stamped) { this.log.push(m); }
  movesFrom(n: number) { return this.log.slice(n); }
  clock(on: boolean) { this.running = on; }

  join(name: string, change = {}) {
    this.here_.add(key(name));
    const refused = this.room.hello({ t: 'hello', v: PROTOCOL, name, key: key(name), moves: 0, tick: 0, ...change });
    if (refused) this.here_.delete(key(name));
    return refused;
  }
  drop(name: string) { this.here_.delete(key(name)); this.room.gone(key(name)); }
  say(name: string, m: Parameters<Room['handle']>[1]) { this.room.handle(key(name), m); }
  last<T extends FromRelay['t']>(name: string, t: T) { return this.got.get(key(name))?.filter((m) => m.t === t).at(-1) as Extract<FromRelay, { t: T }> | undefined; }
  names() { return this.saved.seats.map((s) => s.name); }
}

describe('a room', () => {
  let w: Fake;
  const begin = (...names: string[]) => { names.forEach((n) => w.join(n)); w.say(names[0], { t: 'start' }); };
  beforeEach(() => { w = new Fake('coop'); });

  it('takes four players with different names, and nobody after the start', () => {
    expect(['Anna', 'Bob', 'Cleo'].map((n) => w.join(n))).toEqual([null, null, null]);
    expect(w.join('ANNA', { key: key('other') })).toMatch(/already has that name/);
    expect(w.join('Dina')).toBeNull();
    expect(w.join('Eric')).toMatch(/full/);
    w.say('Anna', { t: 'start' });
    w.drop('Dina');
    expect(w.join('Eric')).toMatch(/started/);
    expect(w.join('Dina')).toBeNull();
    expect(w.last('Dina', 'room')).toMatchObject({ you: 3, room: { started: true } });
  });
  it('is started by the first player, and not alone', () => {
    w.join('Anna');
    w.say('Anna', { t: 'start' });
    expect(w.saved.started).toBe(false);
    w.join('Bob');
    w.say('Bob', { t: 'start' });
    expect(w.saved.started).toBe(false);
    w.say('Anna', { t: 'start' });
    expect(w.saved.started).toBe(true);
  });
  it('frees the seat of someone who leaves before the start', () => {
    w.join('Anna'); w.join('Bob');
    w.drop('Anna');
    expect(w.names()).toEqual(['Bob']);
    expect(w.last('Bob', 'room')!.you).toBe(0);
  });
  it('refuses another version', () => expect(w.join('Anna', { v: PROTOCOL + 1 })).toMatch(/versions/));
  it('never tells anyone the key of another player', () => {
    begin('Anna', 'Bob');
    expect(JSON.stringify(w.got.get(key('Bob')))).not.toContain(key('Anna'));
  });

  it('puts moves in one order for all, and plays them back to someone who returns', () => {
    begin('Anna', 'Bob');
    w.say('Anna', { t: 'move', move: { type: 'a' } });
    w.drop('Bob');
    w.say('Anna', { t: 'move', move: { type: 'b' } });
    w.join('Bob', { moves: 1 });
    expect(w.last('Bob', 'moves')!.list).toEqual([{ n: 1, tick: 0, seat: 0, move: { type: 'b' } }]);
    w.join('Bob', { moves: 0 });
    expect(w.last('Bob', 'moves')!.list.map((m) => m.n)).toEqual([0, 1]);
  });
  it('runs the clock only during a wave, at the chosen speed', () => {
    begin('Anna', 'Bob');
    expect(w.running).toBe(false);
    w.say('Anna', { t: 'running', wave: 1 });
    expect(w.running).toBe(true);
    w.say('Bob', { t: 'pace', speed: 4, paused: false });
    w.room.beat();
    expect(w.last('Anna', 'tick')).toEqual({ t: 'tick', tick: 12 });
    w.say('Bob', { t: 'pace', speed: 4, paused: true });
    expect(w.running).toBe(false);
    w.say('Bob', { t: 'pace', speed: 1, paused: false });
    w.say('Anna', { t: 'rest', wave: 1, print: 'x' });
    expect(w.running).toBe(true);
    w.say('Bob', { t: 'rest', wave: 1, print: 'x' });
    expect(w.running).toBe(false);
    // The slowest player's news of the start comes after the end.
    w.say('Bob', { t: 'running', wave: 1 });
    expect(w.running).toBe(false);
  });
  it('does not wait for someone who is gone, and stops when all are', () => {
    begin('Anna', 'Bob');
    w.say('Anna', { t: 'running', wave: 1 });
    w.say('Anna', { t: 'rest', wave: 1, print: 'x' });
    w.drop('Bob');
    expect(w.running).toBe(false);
    w.say('Anna', { t: 'running', wave: 2 });
    w.drop('Anna');
    expect(w.running).toBe(false);
    w.join('Anna', { tick: 90 });
    expect(w.running).toBe(true);
    expect(w.last('Anna', 'moves')!.tick).toBe(90);
  });
  it('has a copy that went its own way built again', () => {
    begin('Anna', 'Bob', 'Cleo');
    w.say('Anna', { t: 'running', wave: 1 });
    [['Anna', 'x'], ['Bob', 'y'], ['Cleo', 'x']].forEach(([n, print]) => w.say(n, { t: 'rest', wave: 1, print }));
    expect(['Anna', 'Bob', 'Cleo'].map((n) => w.last(n, 'again') !== undefined)).toEqual([false, true, false]);
  });
  it('has both built again when two disagree', () => {
    begin('Anna', 'Bob');
    w.say('Anna', { t: 'running', wave: 1 });
    [['Anna', 'x'], ['Bob', 'y']].forEach(([n, print]) => w.say(n, { t: 'rest', wave: 1, print }));
    expect(['Anna', 'Bob'].map((n) => w.last(n, 'again') !== undefined)).toEqual([true, true]);
  });
  it('shows everyone the score of a race, where moves stay at home', () => {
    w = new Fake('vs');
    begin('Anna', 'Bob');
    const score = { wave: 4, castle: 90, kills: 31, damage: 1200, state: 'playing' as const };
    w.say('Bob', { t: 'score', score });
    expect(w.last('Anna', 'room')!.room.players[1].score).toEqual(score);
    w.say('Bob', { t: 'move', move: { type: 'a' } });
    expect(w.log).toEqual([]);
  });
});

describe('messages', () => {
  it.each(['Bo', 'Maximilian', 'a b', 'x<b>', '', 'a-b-c'])('does not take %s as a name', (n) => expect(isName(n)).toBe(false));
  it.each(['Bob', 'Åsa', 'Fritjof8', '123'])('takes %s as a name', (n) => expect(isName(n)).toBe(true));
  it.each(['', 'null', '[]', '{"t":"constructor"}', '{"t":"pace","speed":99,"paused":false}', '{"t":"score","score":{"wave":-1}}', '{"t":"move"}', `{"t":"move","move":{"type":"${'x'.repeat(2000)}"}}`])(
    'throws away %s', (text) => expect(readMessage(text)).toBeNull());
  it('makes codes that can be read back, however they are typed', () => {
    for (const d of [0, 0.5, 0.9999]) { const code = makeCode(() => d); expect(readCode(code)).toBe(code); }
    expect(['ruby 4821', 'RUBY4821', ' Ruby-4821 ', 'https://x.github.io/lapidary/#RUBY-4821', '/rooms/RUBY-4821'].map(readCode)).toEqual(Array(5).fill('RUBY-4821'));
    expect(['RUBY', 'ROCK-1234', '4821', 'RUBY-482'].map(readCode)).toEqual([null, null, null, null]);
  });
});
