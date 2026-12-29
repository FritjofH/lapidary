import { describe, expect, it } from 'vitest';
import type { Player, Score } from '../src/net/messages';
import { raceOver, Reporter, scoreOf, standings } from '../src/net/race';
import { autoplay } from '../src/sim/autoplay';
import { Game } from '../src/sim/game';

const player = (seat: number, score: Partial<Score> | null, here = true): Player =>
  ({ seat, name: `P${seat}`, here, left: false, score: score && { wave: 1, castle: 100, kills: 0, damage: 0, state: 'playing', ...score } });
const order = (...players: Player[]) => standings(players).map((p) => p.seat);

describe('a race', () => {
  it('puts winners first, then the furthest wave, then the fullest vault', () => {
    expect(order(player(0, null), player(1, { wave: 9, castle: 50 }), player(2, { wave: 9, castle: 60 }), player(3, { wave: 2, state: 'won' }))).toEqual([3, 2, 1, 0]);
  });
  it('is over when everyone is done or away', () => {
    expect(raceOver([player(0, { state: 'lost' }), player(1, {})])).toBe(false);
    expect(raceOver([player(0, { state: 'lost' }), player(1, {}, false)])).toBe(true);
  });
  it('reports at most once a second, but the end at once, and again after an interruption', () => {
    const sent: Score[] = [], game = Game.begin(3, 'normal'), s = game.state;
    const r = new Reporter({ send: (m) => { if (m.t === 'score') sent.push(m.score); return true; } });
    r.update(s, 0); s.kills = 1; r.update(s, 0.5);
    expect(sent).toHaveLength(1);
    r.update(s, 0.6);
    expect(sent).toHaveLength(2);
    s.phase = 'lost'; r.update(s, 0);
    expect(sent.at(-1)!.state).toBe('lost');
    r.update(s, 9);
    expect(sent).toHaveLength(3);
    r.forget(); r.update(s, 0);
    expect(sent).toHaveLength(4);
  });
  it('gives the relay whole numbers it accepts', () => {
    const { damage, castle } = scoreOf(autoplay(5, 'planner', 6).game.state);
    expect(damage).toBeGreaterThan(0);
    expect(Number.isInteger(damage) && Number.isInteger(castle)).toBe(true);
  });
});
