import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bestTests, history, remember, summarize, testResults, type Played } from '../src/history';
import { loadGame, recordResult, results, saveGame } from '../src/save';
import { outcome } from '../src/ui/format';
import { autoplay } from '../src/sim/autoplay';
import { newState, type GameState } from '../src/sim/state';

const KEY = 'lapidary.history';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  });
});

const lost = (seed: number, change: Partial<GameState> = {}): GameState => ({ ...newState(seed), phase: 'lost', castle: 0, wave: 10, kills: 50, leaks: 4, ...change });
const sum = (map: Record<string, number>) => Object.values(map).reduce((a, b) => a + b, 0);

describe('the tally of a running game', () => {
  const { state } = autoplay(1, 'planner', 99).game;
  it('accounts for every leak, and for the damage of towers that were used up', () => {
    expect(sum(state.tally.leaks)).toBe(state.leaks);
    expect(sum(state.tally.damage)).toBeGreaterThanOrEqual(state.towers.reduce((n, t) => n + t.totalDamage, 0) - 1);
    expect(state.tally.made.silverKnight).toBeGreaterThan(0);
  });
  it('is rebuilt for a game saved before tallies existed, so that the game is not lost', () => {
    const { tally: _, ...old } = autoplay(1, 'planner', 20).game.state;
    store.set('lapidary.save', JSON.stringify(old));
    const loaded = loadGame()!;
    expect(loaded.wave).toBe(old.wave);
    expect(sum(loaded.tally.damage)).toBeCloseTo(old.towers.reduce((n, t) => n + t.totalDamage, 0));
  });
  it('is rebuilt when it is damaged', () => {
    const { state: s } = autoplay(1, 'planner', 3).game;
    store.set('lapidary.save', JSON.stringify({ ...s, tally: { leaks: 'x' } }));
    expect(loadGame()!.tally.leaks).toEqual({});
  });
  it('comes back with a saved game', () => {
    const { state: s } = autoplay(1, 'planner', 12).game;
    saveGame(s);
    expect(loadGame()!.tally).toEqual(s.tally);
  });
});

describe('history', () => {
  it('keeps every finished game, oldest first, and each only once', () => {
    remember(lost(1));
    remember(lost(1));
    remember(lost(2, { phase: 'won', castle: 80, wave: 50 }));
    expect(history().map((g) => [g.seed, g.won])).toEqual([[1, false], [2, true]]);
  });
  it('skips damaged entries', () => {
    remember(lost(1));
    store.set(KEY, JSON.stringify([...JSON.parse(store.get(KEY)!), null, 7, { seed: 3 }]));
    expect(history()).toHaveLength(1);
    store.set(KEY, '{broken');
    expect(history()).toEqual([]);
  });
  it('drops the oldest games when it is full', () => {
    for (let i = 0; i < 305; i++) remember(lost(i));
    expect(history()).toHaveLength(300);
    expect(history()[0].seed).toBe(5);
  });
  it('never throws when storage is blocked', () => {
    const fail = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail });
    expect(() => remember(lost(1))).not.toThrow();
    expect(history()).toEqual([]);
  });
});

describe('summary', () => {
  const game = (change: Partial<Played>): Played =>
    ({ date: '2026-12-28T10:00:00Z', seed: 1, won: false, wave: 10, castle: 0, kills: 100, leaks: 5, tally: { made: {}, damage: {}, leaks: {} }, ...change });
  it('is null without games', () => expect(summarize([])).toBeNull());
  it('adds the games up and ranks towers and creatures', () => {
    const s = summarize([
      game({ tally: { made: { silver: 2, gold: 1 }, damage: { R1: 10, silver: 90 }, leaks: { flying: 4, boss: 1 } } }),
      game({ won: true, wave: 50, kills: 300, tally: { made: { gold: 4, removedTower: 9 }, damage: { silver: 100 }, leaks: { boss: 5 } } }),
    ])!;
    expect(s).toMatchObject({ games: 2, wins: 1, averageWave: 30, kills: 400, leaks: 10 });
    expect(s.made).toEqual([{ kind: 'gold', amount: 5, share: 1 }, { kind: 'silver', amount: 2, share: 0.4 }]);
    expect(s.damage.map((r) => [r.kind, r.amount])).toEqual([['silver', 190], ['R1', 10]]);
    expect(s.leaked.map((r) => [r.kind, r.amount])).toEqual([['boss', 6], ['flying', 4]]);
  });
});

describe('games won before there was a last boss', () => {
  it('still count as won, beside new ones', () => {
    remember(lost(1, { phase: 'won', castle: 80, wave: 50 }));
    remember(lost(2, { phase: 'won', castle: 70, wave: 51 }));
    recordResult(lost(1, { phase: 'won', castle: 80, wave: 50 }));
    expect(summarize(history())).toMatchObject({ games: 2, wins: 2 });
    expect(results().map(outcome)).toEqual(['Won with 80 vault HP']);
  });
});

describe('difficulty and damage tests', () => {
  const played = (change: Partial<Played>): Played =>
    ({ date: '2026-12-28T10:00:00Z', seed: 1, won: false, wave: 20, castle: 0, kills: 100, leaks: 5, tally: { made: {}, damage: {}, leaks: {} }, ...change });
  it('counts games from before there was a choice as Normal, without tests', () => {
    const s = summarize([played({}), played({ won: true }), played({ difficulty: 'hard', won: true })])!;
    expect(s.byDifficulty).toEqual([{ difficulty: 'normal', games: 2, wins: 1 }, { difficulty: 'hard', games: 1, wins: 1 }]);
    expect(bestTests([played({})])).toEqual([]);
  });
  it('finds the best score of each test, and what it was played on', () => {
    const games = [played({ tests: [100, 900] }), played({ tests: [300], difficulty: 'easy' })];
    expect(bestTests(games)).toEqual([{ wave: 15, score: 300, difficulty: 'easy' }, { wave: 30, score: 900, difficulty: 'normal' }]);
  });
  it('drops entries with a damaged difficulty or score list', () => {
    const good = played({ difficulty: 'extreme', tests: [5] });
    store.set(KEY, JSON.stringify([good, { ...good, difficulty: 'constructor' }, { ...good, tests: 'x' }, { ...good, tests: [-1] }]));
    expect(history()).toEqual([good]);
  });
  it('marks a new best against earlier games only, though this one is already stored', () => {
    remember(lost(1, { wave: 40, tests: [100, 900] }));
    const now = lost(2, { wave: 40, tests: [200, 500] });
    remember(now);
    expect(testResults(now)).toEqual([{ wave: 15, score: 200, best: true }, { wave: 30, score: 500, best: false }]);
  });
  it('claims no best when storage is blocked', () => {
    const fail = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail });
    expect(testResults(lost(1, { tests: [10] }))[0].best).toBe(false);
  });
});
