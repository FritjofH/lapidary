import { describe, expect, it } from 'vitest';
import { PROTOCOL } from '../src/net/messages';
import { judgeAlone, judgeDaily, readEntry, taped, weigh, type Row, type Tape } from '../src/net/scores';
import { dailyGame } from '../src/daily';
import { nextMove } from '../src/sim/bot';
import { Game } from '../src/sim/game';

/** Plays like a person: moves are taped with the ticks of the fights so far. */
function play(game: Game, stopAt = 99): Tape {
  const tape: Tape = { ticks: 0, moves: [] };
  while (!['won', 'lost'].includes(game.state.phase) && game.state.wave < stopAt) {
    const c = nextMove(game, 'naive');
    if (c) { tape.moves.push(taped(tape.ticks, c)); game.dispatch(c); }
    else { game.tick(); tape.ticks++; }
  }
  return tape;
}

describe('scores', () => {
  const game = Game.begin(7, 'normal'), tape = play(game);

  it('come from playing the moves again', () => {
    const { wave, kills } = game.state;
    expect(judgeAlone(7, 'normal', tape)!.row).toMatchObject({ won: false, wave, kills, castle: 0, endless: 0 });
  });
  it('are not given for a game without an end', () => {
    expect(judgeAlone(7, 'normal', { ...tape, ticks: tape.ticks - 50 })).toBeNull();
    expect(judgeAlone(7, 'normal', { ticks: 0, moves: [] })).toBeNull();
  });
  it('change with the moves, the gems and the difficulty, so that nothing can be made up', () => {
    const honest = judgeAlone(7, 'normal', tape)!, longer = { ...tape, ticks: 600_000 };
    for (const other of [judgeAlone(8, 'normal', longer), judgeAlone(7, 'easy', longer), judgeAlone(7, 'normal', { ...longer, moves: tape.moves.slice(0, -9) })])
      expect(other?.game).not.toBe(honest.game);
  });
  it('of the daily game are for the gems of that day', () => {
    const daily = dailyGame('2026-12-29'), result = judgeDaily('2026-12-29', play(daily))!;
    expect(result.row).toMatchObject({ wave: daily.state.wave, kills: daily.state.kills });
  });
  it('rank a hard win over an easy one, and any win over a loss', () => {
    const row = (r: Partial<Row>) => weigh({ difficulty: 'normal', won: false, wave: 1, castle: 0, kills: 0, endless: 0, ...r }).map((n) => String(n).padStart(6, '0')).join();
    const best = [row({ won: true, difficulty: 'hard', castle: 5 }), row({ won: true, endless: 60, castle: 1 }), row({ won: true, castle: 90 }), row({ won: true, castle: 80 }), row({ wave: 40, difficulty: 'extreme' }), row({ wave: 39, kills: 900 })];
    expect([...best].sort().reverse()).toEqual(best);
  });
});

describe('an entry', () => {
  const good = { v: PROTOCOL, kind: 'solo', name: 'Anna', seed: 7, difficulty: 'normal', tape: { ticks: 5, moves: [[0, { type: 'place', x: 1, y: 1 }]] } };
  it('is read when it is proper', () => expect(readEntry(JSON.stringify(good))).toEqual(good));
  it.each([
    { v: 99 }, { kind: 'best' }, { kind: 'constructor' }, { name: 'x' }, { name: '<script>' }, { seed: -1 }, { seed: 1.5 }, { difficulty: 'toString' },
    { tape: { ticks: 1e12, moves: [] } }, { tape: { ticks: 1, moves: Array(5001).fill([0, { type: 'x' }]) } }, { tape: { ticks: 1, moves: [[0]] } }, { tape: null }, { kind: 'daily', day: 'today' },
  ])('is thrown away otherwise: %o', (change) => expect(readEntry(JSON.stringify({ ...good, ...change }))).toBeNull());
});
