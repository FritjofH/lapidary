import { beforeEach, describe, expect, it, vi } from 'vitest';
import { judgeAlone } from '../src/net/scores';
import { loadGame, saveGame } from '../src/save';
import { nextMove } from '../src/sim/bot';
import { Game } from '../src/sim/game';
import { Recorder } from '../src/tape';

/** Plays and saves as the app does, up to a wave or the end. */
function play(game: Game, recorder: Recorder, until: () => boolean) {
  while (!until() && !['won', 'lost'].includes(game.state.phase)) {
    const c = nextMove(game, 'naive');
    if (c) { game.dispatch(c); recorder.move(c); }
    else { game.tick(); recorder.tick(); }
    if (c || game.state.phase !== 'wave') { saveGame(game.state); recorder.save(game); }
  }
}

describe('the tape of a game', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  });

  it.each([['between waves', 'place'], ['during a wave', 'wave']])('goes on after a reload %s', (_, phase) => {
    const first = Game.begin(7, 'normal');
    play(first, Recorder.fresh(''), () => first.state.wave === 3 && first.state.phase === phase);
    const second = Game.load(loadGame()!), recorder = Recorder.resume('', second);
    expect(recorder).not.toBeNull();
    play(second, recorder!, () => false);
    expect(judgeAlone(7, 'normal', recorder!.tape)?.row).toMatchObject({ wave: second.state.wave, kills: second.state.kills });
  });
  it('is not used for another game', () => {
    const one = Game.begin(7, 'normal'), other = Game.begin(8, 'normal');
    play(one, Recorder.fresh(''), () => one.state.wave === 2);
    expect(Recorder.resume('', other)).toBeNull();
  });
});
