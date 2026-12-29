import { beforeEach, describe, expect, it } from 'vitest';
import { newRoom, Room, wake, type Saved, type World } from '../relay/src/room';
import { RAIDS } from '../src/data/raids';
import { PROTOCOL, readMessage, type FromRelay, type Mode, type Score, type Stamped, type ToRelay } from '../src/net/messages';

const NAMES = ['Anna', 'Bob', 'Cleo'];
const key = (name: string) => name.toLowerCase().padEnd(16, 'x');

class Fake implements World {
  readonly online = new Set<string>(); readonly got: { to: string; m: FromRelay }[] = []; readonly log: Stamped[] = [];
  saved: Saved; room: Room;
  constructor(mode: Mode, attacks: boolean) { this.saved = newRoom('RUBY-123456', { mode, difficulty: 'normal', attacks }, 7); this.room = new Room(this.saved, this); }
  send(to: string, m: FromRelay) { if (this.online.has(to)) this.got.push({ to, m: structuredClone(m) }); }
  here() { return this.online; }
  save(s: Saved) { this.saved = structuredClone(s); }
  append(m: Stamped) { this.log.push(structuredClone(m)); }
  movesFrom(n: number) { return this.log.slice(n); }
  clock() {}
  close() {}
  join(name: string, moves = 0) {
    this.online.add(key(name));
    return this.room.hello({ t: 'hello', v: PROTOCOL, name, key: key(name), moves, tick: 0, spare: false }, false);
  }
  say(name: string, m: Parameters<Room['handle']>[1]) { this.room.handle(key(name), m); }
  score(name: string, change: Partial<Score>) { this.say(name, { t: 'score', score: { wave: 8, castle: 100, kills: 0, damage: 0, state: 'playing', ...change } }); }
  heard<T extends FromRelay['t']>(name: string, t: T) { return this.got.filter((g) => g.to === key(name) && g.m.t === t).map((g) => g.m as Extract<FromRelay, { t: T }>); }
}

let w: Fake;
function begin(mode: Mode = 'vs', attacks = true) {
  w = new Fake(mode, attacks);
  for (const name of NAMES) w.join(name);
  w.say('Anna', { t: 'start' });
  if (mode === 'vs') for (const name of NAMES) w.score(name, {});
}
const attack = (from: string, to: number) => { const before = w.log.length; w.say(from, { t: 'raid', to, pack: 'rats' }); return w.log.length > before; };

describe('attacks through the relay', () => {
  beforeEach(() => begin());
  it('are ordered, stored and told to everyone, for the wave after the one the target is at', () => {
    w.score('Bob', { wave: 6 });
    expect(attack('Anna', 1)).toBe(true);
    const stamped = { n: 0, tick: 0, seat: 0, move: { type: 'raid', to: 1, pack: 'rats', wave: 7 } };
    expect(w.log).toEqual([stamped]);
    for (const name of NAMES) expect(w.heard(name, 'moves').at(-1)!.list).toEqual([stamped]);
  });
  it('are refused when the target cannot be attacked', () => {
    expect(attack('Anna', 0), 'yourself').toBe(false);
    expect(attack('Anna', 3), 'nobody').toBe(false);
    w.score('Bob', { state: 'lost' });
    expect(attack('Anna', 1), 'out of the race').toBe(false);
    expect(attack('Bob', 0), 'from someone who is out').toBe(false);
    w.score('Cleo', { wave: RAIDS.first - 2 });
    expect(attack('Anna', 2), 'too early').toBe(false);
    w.score('Cleo', { wave: RAIDS.last });
    expect(attack('Anna', 2), 'no wave left').toBe(false);
    w.score('Cleo', { wave: 9 });
    expect(attack('Anna', 2)).toBe(true);
    w.say('Cleo', { t: 'leave' });
    expect(attack('Anna', 2), 'gone').toBe(false);
  });
  it('are limited for each target and wave, whoever sends them', () => {
    expect([attack('Anna', 2), attack('Bob', 2), attack('Bob', 2), attack('Anna', 2)]).toEqual([true, true, true, false]);
    expect(attack('Anna', 1)).toBe(true);
    w.score('Cleo', { wave: 9 });
    expect(attack('Anna', 2)).toBe(true);
  });
  it('do not exist in a plain race, in a game together, or before the start', () => {
    for (const [mode, attacks] of [['vs', false], ['coop', true], ['coop', false]] as const) {
      begin(mode, attacks);
      expect(attack('Anna', 1), `${mode} ${attacks}`).toBe(false);
      expect(w.heard('Bob', 'room').at(-1)!.room.attacks).toBe(false);
    }
    w = new Fake('vs', true);
    w.join('Anna'); w.join('Bob');
    expect(attack('Anna', 1)).toBe(false);
    expect(w.heard('Bob', 'room').at(-1)!.room.attacks).toBe(true);
  });
  it('are told again to whoever comes back, from where they were', () => {
    attack('Anna', 1); attack('Anna', 2);
    w.join('Bob', 1);
    expect(w.heard('Bob', 'moves').at(-1)!.list.map((m) => m.n)).toEqual([1]);
    w.join('Bob', 2);
    expect(w.heard('Bob', 'moves').at(-1)!.list).toEqual([]);
  });
  it('are not lost or repeated when the relay slept', () => {
    attack('Anna', 1);
    w.room = new Room(wake(w.saved, w.log.at(-1)), w);
    attack('Anna', 1); attack('Cleo', 1);
    expect(w.log.map((m) => m.n)).toEqual([0, 1, 2]);
    expect(attack('Anna', 1)).toBe(false);
  });
  it('keep a race away from the toplist', () => {
    expect(w.room.ticket(key('Anna'))).toBeNull();
    begin('vs', false);
    expect(w.room.ticket(key('Anna'))).not.toBeNull();
  });
});

describe('a ping', () => {
  const ping: Extract<ToRelay, { t: 'ping' }> = { t: 'ping', at: [4, 5], kind: 'build' };
  it('goes to the others in a game together, and is not stored', () => {
    begin('coop', false);
    w.say('Bob', ping);
    expect(w.heard('Anna', 'ping')).toEqual([{ ...ping, seat: 1 }]);
    expect(w.heard('Bob', 'ping')).toEqual([]);
    expect(w.log).toEqual([]);
  });
  it('is not passed on in a race', () => {
    begin();
    w.say('Bob', ping);
    expect(w.heard('Anna', 'ping')).toEqual([]);
  });
});

describe('messages', () => {
  const ok = (m: unknown) => readMessage(JSON.stringify(m)) !== null;
  it('are read only when they are proper', () => {
    expect(ok({ t: 'ping', at: [1, 2.5], kind: 'look' })).toBe(true);
    for (const bad of [{ at: null, kind: 'look' }, { at: [1, 99], kind: 'look' }, { at: [1, 2], kind: 'shout' }, { at: [1, 2] }]) expect(ok({ t: 'ping', ...bad })).toBe(false);
    expect(ok({ t: 'raid', to: 1, pack: 'rats' })).toBe(true);
    for (const bad of [{ to: 4, pack: 'rats' }, { to: 1, pack: 'toString' }, { to: 1 }, { to: '1', pack: 'rats' }]) expect(ok({ t: 'raid', ...bad })).toBe(false);
  });
});
