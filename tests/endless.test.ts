import { beforeEach, describe, expect, it } from 'vitest';
import { FINAL_EVERY, waveFor, WAVES } from '../src/data/waves';
import { bestEndless, history, remember, summarize } from '../src/history';
import { loadGame, recordEndless, recordResult, results, saveGame } from '../src/save';
import { autoplay } from '../src/sim/autoplay';
import { Game } from '../src/sim/game';
import { newState, type GameState } from '../src/sim/state';

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v), removeItem: (k: string) => stored.delete(k) } });
});

const victory = (seed: number): GameState => ({ ...newState(seed), phase: 'won', wave: WAVES.length, castle: 60, kills: 500 });
const goOn = (s: GameState) => { const g = new Game(s.seed, s); expect(g.dispatch({ type: 'endless' })).toBeNull(); return g; };
const fall = (s: GameState, wave: number) => { goOn(s); Object.assign(s, { phase: 'lost', wave, castle: 0, kills: 700 }); };

describe('endless waves', () => {
  it('grow without end', () => {
    const spiders = [51, 61, 71, 81].map((n) => waveFor(n + 5, 'normal').hp);
    expect(spiders).toEqual([...spiders].sort((a, b) => a - b));
    expect(spiders[3]).toBeGreaterThan(spiders[0] * 10);
  });
  it('bring the last boss back', () => {
    const finals = Array.from({ length: 120 }, (_, i) => i + 1).filter((n) => waveFor(n, 'normal').kind === 'final');
    expect(finals).toEqual([WAVES.length, 3 * FINAL_EVERY, 4 * FINAL_EVERY]);
  });
});

describe('going on after the win', () => {
  it('needs a win', () => expect(new Game(1).dispatch({ type: 'endless' })).toMatch('Win'));
  it('builds on with the same board, and can be saved', () => {
    const s = victory(4), g = goOn(s);
    expect([s.phase, s.wave, s.endless]).toEqual(['place', WAVES.length + 1, true]);
    expect(g.dispatch({ type: 'place', x: 10, y: 25 })).toBeNull();
    saveGame(s);
    expect(loadGame()).toEqual(s);
  });
  it('drops a save that claims a late wave without a win', () => {
    saveGame({ ...newState(4), wave: 60 });
    expect(loadGame()).toBeNull();
  });
  it('lets the bot play until it falls, without breaking a rule', () => {
    const log = autoplay(1, 'planner', 999, 'easy', true);
    expect([log.won, log.game.state.phase]).toEqual([true, 'lost']);
    expect(log.wave).toBeGreaterThan(WAVES.length);
    expect(log.game.state.tests).toHaveLength(3);
  }, 60_000);
});

describe('records', () => {
  it('keep the win, and add how far it went', () => {
    const s = victory(7);
    remember(s);
    recordResult(s);
    fall(s, 63);
    for (let twice = 0; twice < 2; twice++) { remember(s); recordEndless(s); }
    expect(history()).toMatchObject([{ won: true, castle: 60, wave: WAVES.length, endless: 63, kills: 700 }]);
    expect(results()).toMatchObject([{ won: true, castle: 60, wave: WAVES.length, endless: 63 }]);
    expect(summarize(history())).toMatchObject({ games: 1, wins: 1 });
  });
  it('name the longest run, without the game that just ended', () => {
    for (const [seed, wave] of [[1, 58], [2, 66], [3, 61]]) { const s = victory(seed); remember(s); fall(s, wave); remember(s); }
    expect(bestEndless(history())?.wave).toBe(66);
    expect(bestEndless(history(), 2)?.wave).toBe(61);
    expect(bestEndless([])).toBeNull();
  });
});
