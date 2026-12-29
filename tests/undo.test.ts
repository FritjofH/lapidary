import { describe, expect, it } from 'vitest';
import { judgeAlone } from '../src/net/scores';
import { brokenRules } from '../src/sim/check';
import { readCommand } from '../src/sim/command';
import { Game, type Command } from '../src/sim/game';
import { canUndo, canWish } from '../src/sim/round';
import { cellIndex } from '../src/sim/grid';
import { loadGame, saveGame } from '../src/save';

const CELLS = [[10, 10], [12, 10], [14, 10], [10, 12], [12, 12]] as const;
const put = (game: Game, i: number) => game.dispatch({ type: 'place', x: CELLS[i][0], y: CELLS[i][1] });
function placed(count: number, game = Game.begin(7, 'normal')) {
  for (let i = 0; i < count; i++) expect(put(game, i)).toBeNull();
  return game;
}
const kinds = (game: Game) => game.state.towers.map((t) => t.kind);
const undo: Command = { type: 'undo' };

describe('taking back the last gem', () => {
  it('frees its cell, and brings the same gem again on another one', () => {
    const game = placed(2), [, kind] = kinds(game);
    expect(game.dispatch(undo)).toBeNull();
    expect(game.state.cells[cellIndex(...CELLS[1])]).toBe(0);
    expect(game.state.towers).toHaveLength(1);
    put(game, 3);
    expect(kinds(game)[1]).toBe(kind);
    expect(brokenRules(game)).toEqual([]);
  });
  it('does not change the gems after it', () => {
    const plain = placed(5), game = placed(2);
    game.dispatch(undo);
    for (const i of [1, 2, 3, 4]) put(game, i);
    expect(kinds(game)).toEqual(kinds(plain));
    expect(game.state.phase).toBe('choose');
  });
  it('works for the last gem of a round, and only before one is kept', () => {
    const game = placed(5);
    expect(game.dispatch(undo)).toBeNull();
    expect(game.state.phase).toBe('place');
    put(game, 4);
    game.dispatch({ type: 'keep', id: game.state.towers[0].id });
    expect(game.dispatch(undo)).toMatch(/take back/i);
  });
  it('works once a round', () => {
    const game = placed(3);
    game.dispatch(undo);
    expect(game.dispatch(undo)).toMatch(/one gem a round/);
    put(game, 2);
    expect(canUndo(game.state)).toBe(false);
    game.state.wave++;
    expect(canUndo(game.state)).toBe(true);
  });
  it('needs a gem', () => expect(Game.begin(7, 'normal').dispatch(undo)).not.toBeNull());
  it('never brings a better gem, by a wish or by better odds', () => {
    for (let seed = 1; seed < 40; seed++) {
      const game = placed(1, Game.begin(seed, 'normal')), [kind] = kinds(game);
      game.state.gold = 5000;
      game.dispatch(undo);
      expect(canWish(game.state)).toBe(false);
      while (game.dispatch({ type: 'upgradeOdds' }) === null);
      put(game, 0);
      expect(kinds(game)).toEqual([kind]);
    }
  });
  it('is each player\'s own in a game together', () => {
    const game = Game.together(7, 'normal', 2);
    game.dispatchAs(0, { type: 'place', x: 10, y: 10 });
    game.dispatchAs(1, { type: 'place', x: 12, y: 10 });
    const [mine, theirs] = kinds(game);
    expect(game.dispatchAs(0, undo)).toBeNull();
    expect(kinds(game)).toEqual([theirs]);
    expect(game.dispatchAs(1, undo)).toBeNull();
    game.dispatchAs(0, { type: 'place', x: 10, y: 12 });
    expect(kinds(game)).toEqual([mine]);
  });
  it('can come over the network, and is played again by the toplist', () => {
    expect(readCommand({ type: 'undo', gold: 9 })).toEqual(undo);
    const game = Game.begin(7, 'normal'), moves: [number, Command][] = [];
    const go = (c: Command) => { moves.push([0, c]); expect(game.dispatch(c)).toBeNull(); };
    go({ type: 'place', x: 10, y: 10 }); go(undo);
    for (const [x, y] of CELLS) go({ type: 'place', x, y });
    go({ type: 'keep', id: game.state.towers[0].id }); go({ type: 'startWave' });
    let ticks = 0;
    while (game.state.phase === 'wave') { game.tick(); ticks++; }
    expect(judgeAlone(7, 'normal', { ticks, moves })!.row).toMatchObject({ wave: 2, kills: game.state.kills, castle: game.state.castle });
  });
  it('survives a reload, and a damaged save does no harm', () => {
    const store = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } });
    const game = placed(2), [, kind] = kinds(game);
    game.dispatch(undo);
    saveGame(game.state);
    const again = Game.load(loadGame()!);
    put(again, 3);
    expect(kinds(again)[1]).toBe(kind);
    saveGame({ ...game.state, undone: { wave: 1, kind: 'constructor' } });
    expect(loadGame()).toBeNull();
  });
});
