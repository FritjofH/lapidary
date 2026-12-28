import { describe, expect, it } from 'vitest';
import { TICK } from '../src/data/balance';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import type { Tower } from '../src/sim/state';
import { reading, standings } from '../src/ui/meter';

const tower = (id: number, waveDamage: number, totalDamage = waveDamage): Tower =>
  ({ id, x: 0, y: 0, kind: 'R1', fresh: false, mvp: 0, kills: 0, waveDamage, totalDamage, cooldown: 0 });

describe('damage meter', () => {
  it('lists the ten best, and leaves out towers that did nothing', () => {
    const list = standings([tower(99, 0), ...Array.from({ length: 12 }, (_, i) => tower(i + 1, (i + 1) * 10))], 'wave');
    expect(list.map((s) => s.tower.id)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(list[0].share).toBe(1);
    expect(list[9].share).toBeCloseTo(0.25);
  });
  it('ranks a wave and a whole game apart', () => {
    const towers = [tower(1, 5, 900), tower(2, 50, 60)];
    expect(standings(towers, 'wave')[0].tower.id).toBe(2);
    expect(standings(towers, 'game')[0].tower.id).toBe(1);
  });
  it('gives damage per second only when it knows the time', () => {
    expect([reading(500, 'wave', 10), reading(4, 'wave', 10), reading(500, 'wave', 0), reading(25_000, 'game', 10)]).toEqual(['50/s', '0.4/s', '500', '25k']);
  });
  it('times the wave, and puts the tower that earns the MVP stack first', () => {
    const { game } = autoplay(7, 'planner', 5);
    while (game.state.phase !== 'wave') game.dispatch(nextMove(game, 'planner')!);
    let ticks = 0;
    while (game.state.phase === 'wave') { game.tick(); ticks++; }
    expect(game.combat!.seconds).toBeCloseTo(ticks * TICK);
    expect(standings(game.state.towers, 'wave')[0].tower.id).toBe(game.lastMvp);
  });
});
