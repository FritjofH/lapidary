import { beforeEach, describe, expect, it } from 'vitest';
import { newRoom, Room, wake, type Saved, type World } from '../relay/src/room';
import { isName, makeCode, PROTOCOL, readCode, readMessage, type FromRelay, type Mode, type Stamped } from '../src/net/messages';

const key = (name: string) => name.toLowerCase().padEnd(16, 'x');

class Fake implements World {
  readonly here_ = new Set<string>(); readonly got = new Map<string, FromRelay[]>(); readonly log: Stamped[] = [];
  running = false;
  readonly saved: Saved; room: Room;
  constructor(mode: Mode) { this.saved = newRoom('RUBY-1234', { mode, difficulty: 'normal' }, 7); this.room = new Room(this.saved, this); }
  send(k: string, m: FromRelay) { if (this.here_.has(k)) this.got.set(k, [...(this.got.get(k) ?? []), structuredClone(m)]); }
  here() { return this.here_; }
  saves = 0;
  save() { this.saves++; }
  append(m: Stamped) { this.log.push(m); }
  movesFrom(n: number) { return this.log.slice(n); }
  clock(on: boolean) { this.running = on; }
  readonly closed: string[] = [];
  close(k: string) { this.closed.push(k); this.here_.delete(k); }

  join(name: string, change = {}) {
    const sitting = this.here_.has(key(name));
    this.here_.add(key(name));
    const refused = this.room.hello({ t: 'hello', v: PROTOCOL, name, key: key(name), moves: 0, tick: 0, spare: false, ...change }, sitting);
    if (refused && !sitting) this.here_.delete(key(name));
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
  it('gives a spare key only a seat where nobody sits', () => {
    begin('Anna', 'Bob');
    expect(w.join('Anna', { spare: true })).toMatch(/sits/);
    w.drop('Anna');
    expect(w.join('Anna', { spare: true })).toBeNull();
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

describe('a room with somebody mean in it', () => {
  let w: Fake;
  beforeEach(() => {
    w = new Fake('coop');
    w.join('Anna'); w.join('Bob');
    w.say('Anna', { t: 'start' });
  });

  it('does not let a returning player throw the clock far ahead', () => {
    w.drop('Bob');
    w.join('Bob', { tick: 1e9 });
    expect(w.saved.tick).toBeLessThan(10_000);
  });
  it('stops taking moves long after any real game would have ended', () => {
    for (let i = 0; i < 6000; i++) w.say('Bob', { t: 'move', move: { type: 'x' } });
    expect(w.log.length).toBeLessThanOrEqual(5000);
  });
  it('skips only players who are away, and only by the word of the relay', () => {
    w.say('Anna', { t: 'skip', seat: 1 });
    expect(w.log).toEqual([]);
    w.drop('Bob');
    w.say('Anna', { t: 'skip', seat: 1 });
    expect(w.log).toMatchObject([{ seat: 1, move: { type: 'skip' } }]);
    expect(readMessage('{"t":"move","move":{"type":"skip"}}')).toBeNull();
  });
  it('stops the clock of a wave that never ends', () => {
    w.say('Bob', { t: 'running', wave: 1 });
    for (let i = 0; i < 40 * 60 * 10 && w.running; i++) w.room.beat();
    expect(w.running).toBe(false);
  });
  it('lets the first player remove someone before the start, who cannot come back', () => {
    w = new Fake('vs');
    w.join('Anna'); w.join('Bob'); w.join('Cleo');
    w.say('Bob', { t: 'remove', seat: 2 });
    expect(w.names()).toEqual(['Anna', 'Bob', 'Cleo']);
    w.say('Anna', { t: 'remove', seat: 1 });
    expect(w.names()).toEqual(['Anna', 'Cleo']);
    expect(w.closed).toEqual([key('Bob')]);
    expect(w.join('Bob')).toMatch(/removed/);
  });
});

describe('leaving a game that runs', () => {
  let w: Fake;
  const begin = (mode: Mode) => { w = new Fake(mode); ['Anna', 'Bob', 'Cleo'].forEach((n) => w.join(n)); w.say('Anna', { t: 'start' }); };

  it('is told to the others at once, and is a move of the game', () => {
    begin('coop');
    w.say('Bob', { t: 'leave' });
    expect(w.last('Anna', 'room')!.room.players[1]).toMatchObject({ here: false, left: true });
    expect(w.log).toMatchObject([{ seat: 1, move: { type: 'left' } }]);
    w.drop('Bob');
    expect(w.log).toHaveLength(1);
  });
  it('is for good, unlike a lost connection', () => {
    begin('coop');
    w.drop('Cleo');
    expect(w.last('Anna', 'room')!.room.players[2]).toMatchObject({ here: false, left: false });
    expect(w.join('Cleo')).toBeNull();
    w.say('Cleo', { t: 'leave' });
    w.say('Cleo', { t: 'move', move: { type: 'a' } });
    w.drop('Cleo');
    expect(w.join('Cleo')).toMatch(/left/);
    expect(w.log).toHaveLength(1);
  });
  it('does not hold up the end of a wave', () => {
    begin('coop');
    w.say('Anna', { t: 'running', wave: 1 });
    ['Anna', 'Cleo'].forEach((n) => w.say(n, { t: 'rest', wave: 1, print: 'x' }));
    expect(w.running).toBe(true);
    w.say('Bob', { t: 'leave' });
    expect(w.running).toBe(false);
  });
  it('is no move in a race', () => {
    begin('vs');
    w.say('Bob', { t: 'leave' });
    expect(w.last('Anna', 'room')!.room.players[1].left).toBe(true);
    expect(w.log).toEqual([]);
  });
  it('cannot be said in the name of the game', () => expect(readMessage('{"t":"move","move":{"type":"left"}}')).toBeNull());
});

describe('pointing at the board', () => {
  it('is passed on to the others, and never stored', () => {
    const w = new Fake('coop');
    ['Anna', 'Bob', 'Cleo'].forEach((n) => w.join(n)); w.say('Anna', { t: 'start' });
    const before = w.saves;
    w.say('Bob', { t: 'point', at: [3.5, 7] });
    expect([w.last('Anna', 'point'), w.last('Cleo', 'point'), w.last('Bob', 'point')]).toEqual([{ t: 'point', seat: 1, at: [3.5, 7] }, { t: 'point', seat: 1, at: [3.5, 7] }, undefined]);
    w.say('Bob', { t: 'point', at: null });
    expect(w.last('Anna', 'point')!.at).toBeNull();
    expect([w.saves, w.log.length]).toEqual([before, 0]);
  });
  it.each(['[1]', '[1,2,3]', '["1",2]', '[-5,2]', '[1,999]', '{}', '"x"'])('is not understood as %s', (at) => expect(readMessage(`{"t":"point","at":${at}}`)).toBeNull());
});

describe('what a room costs', () => {
  const score = { wave: 4, castle: 90, kills: 0, damage: 0, state: 'playing' as const };
  it('is one stored score for each wave of a race, however often it is told', () => {
    const w = new Fake('vs');
    w.join('Anna'); w.join('Bob'); w.say('Anna', { t: 'start' });
    const before = w.saves;
    for (let kills = 0; kills < 100; kills++) w.say('Bob', { t: 'score', score: { ...score, kills } });
    expect(w.saves - before).toBe(1);
    expect(w.last('Anna', 'room')!.room.players[1].score!.kills).toBe(99);
    w.say('Bob', { t: 'score', score: { ...score, state: 'lost' } });
    expect(w.saves - before).toBe(2);
  });
});

describe('a relay that slept', () => {
  it('knows from the moves alone how far a room got, so that moves need no second write', () => {
    const w = new Fake('coop');
    w.join('Anna'); w.join('Bob'); w.say('Anna', { t: 'start' }); w.say('Anna', { t: 'running', wave: 1 });
    const asleep = structuredClone(w.saved), before = w.saves;
    for (let i = 0; i < 8; i++) w.room.beat();
    w.say('Bob', { t: 'move', move: { type: 'a' } }); w.say('Anna', { t: 'move', move: { type: 'b' } });
    expect(w.saves).toBe(before);
    expect(wake(asleep, w.log.at(-1))).toMatchObject({ moves: 2, tick: 24 });
  });
  it('starts from nothing in a new room', () => expect(wake(newRoom('RUBY-123456', { mode: 'vs', difficulty: 'easy' }, 1), undefined)).toMatchObject({ moves: 0, tick: 0 }));
});

describe('messages', () => {
  it.each(['Bo', 'Maximilian', 'a b', 'x<b>', '', 'a-b-c'])('does not take %s as a name', (n) => expect(isName(n)).toBe(false));
  it.each(['Bob', 'Åsa', 'Fritjof8', '123'])('takes %s as a name', (n) => expect(isName(n)).toBe(true));
  it.each(['', 'null', '[]', '{"t":"constructor"}', '{"t":"pace","speed":99,"paused":false}', '{"t":"score","score":{"wave":-1}}', '{"t":"move"}', `{"t":"move","move":{"type":"${'x'.repeat(2000)}"}}`])(
    'throws away %s', (text) => expect(readMessage(text)).toBeNull());
  it('makes codes that can be read back, however they are typed', () => {
    for (const d of [0, 0.5, 0.9999]) { const code = makeCode(() => d); expect(readCode(code)).toBe(code); }
    expect(['ruby 482107', 'RUBY482107', ' Ruby-482107 ', 'https://x.github.io/lapidary/#RUBY-482107', '/rooms/RUBY-482107'].map(readCode)).toEqual(Array(5).fill('RUBY-482107'));
    expect(['RUBY', 'ROCK-123456', '482107', 'RUBY-4821'].map(readCode)).toEqual([null, null, null, null]);
  });
});
