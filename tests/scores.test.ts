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
  it('are given to a game that was abandoned, for the wave it had reached', () => {
    const left = Game.begin(7, 'normal'), part = play(left, 5);
    expect(judgeAlone(7, 'normal', part)!.row).toMatchObject({ won: false, wave: 5, kills: left.state.kills, endless: 0 });
    expect(judgeAlone(7, 'normal', { ...tape, ticks: tape.ticks - 50 })!.row).toMatchObject({ won: false, wave: game.state.wave });
  });
  it('are not given before the first wave is over', () => {
    expect(judgeAlone(7, 'normal', { ticks: 0, moves: [] })).toBeNull();
    expect(judgeAlone(7, 'normal', { ...tape, ticks: 50 })).toBeNull();
  });
  it('count one game once, however often and however far it is sent in', () => {
    expect(judgeAlone(7, 'normal', play(Game.begin(7, 'normal'), 5))!.game).toBe(judgeAlone(7, 'normal', tape)!.game);
  });
  it('change with the moves, the gems and the difficulty, so that nothing can be made up', () => {
    const honest = judgeAlone(7, 'normal', tape)!, longer = { ...tape, ticks: 600_000 };
    for (const other of [judgeAlone(8, 'normal', longer), judgeAlone(7, 'easy', longer)]) expect(other?.game).not.toBe(honest.game);
    expect(judgeAlone(7, 'normal', { ...longer, moves: tape.moves.slice(0, -9) })!.row.wave).toBeLessThan(honest.row.wave);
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
  // A page can be older than the relay: a game may take an hour, and the relay can be updated meanwhile.
  it('of a game that began before an update is read as long as the rules are the same', () => expect(readEntry(JSON.stringify({ ...good, v: 2 }))).toMatchObject({ seed: 7 }));
  it.each([
    { v: 99 }, { v: 1 }, { v: '3' }, { v: 2.5 }, { kind: 'best' }, { kind: 'constructor' }, { name: 'x' }, { name: '<script>' }, { seed: -1 }, { seed: 1.5 }, { difficulty: 'toString' },
    { tape: { ticks: 1e12, moves: [] } }, { tape: { ticks: 1, moves: Array(5001).fill([0, { type: 'x' }]) } }, { tape: { ticks: 1, moves: [[0]] } }, { tape: null }, { kind: 'daily', day: 'today' },
  ])('is thrown away otherwise: %o', (change) => expect(readEntry(JSON.stringify({ ...good, ...change }))).toBeNull());
});
