import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_WISH, SIZE } from '../src/data/balance';
import { WAVES } from '../src/data/waves';
import { clearGame, loadGame, recordResult, results, saveGame } from '../src/save';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import { Game } from '../src/sim/game';
import { cellIndex } from '../src/sim/grid';
import { newState, type GameState } from '../src/sim/state';

const SAVE = 'lapidary.save', RESULTS = 'lapidary.results';
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

const PLAYED = JSON.stringify((() => {
  const s = autoplay(11, 'planner', 2).game.state;
  s.slates.push({ id: s.nextId++, x: 10, y: 25, kind: 'frost', power: 4, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 });
  return s;
})());
const played = (): GameState => JSON.parse(PLAYED);

function playWave(g: Game) {
  const from = g.state.wave;
  while (g.state.wave === from && g.state.phase !== 'lost') {
    const move = nextMove(g, 'planner');
    if (move) expect(g.dispatch(move)).toBeNull();
    else g.tick();
  }
}

describe('saved game', () => {
  it('comes back the same after a played wave, and plays on the same', () => {
    const a = new Game(11, played());
    expect(a.state.wave).toBe(3);
    expect(a.state.towers.length).toBeGreaterThan(0);
    saveGame(a.state);
    const loaded = loadGame()!;
    expect(loaded).toEqual(a.state);
    const b = Game.load(loaded);
    playWave(a);
    playWave(b);
    expect(b.state).toEqual(a.state);
  });
  it('can be taken at every step of a round', () => {
    const g = new Game(5);
    const seen = new Set<string>();
    for (;;) {
      saveGame(g.state);
      expect(loadGame()).toEqual(g.state);
      seen.add(g.state.phase);
      const move = nextMove(g, 'planner')!;
      if (move.type === 'startWave') break;
      g.dispatch(move);
    }
    expect([...seen]).toEqual(['place', 'choose', 'ready']);
  });
  it.each(['wave', 'won', 'lost'] as const)('is not touched in phase %s', (phase) => {
    saveGame(newState(1));
    const before = store.get(SAVE);
    saveGame({ ...newState(2), phase });
    expect(store.get(SAVE)).toBe(before);
  });
  it('is gone after clearing', () => {
    saveGame(newState(1));
    clearGame();
    expect(loadGame()).toBeNull();
  });

  const broken: [string, (s: any) => unknown][] = [
    ['null', () => null],
    ['a list', () => []],
    ['an old version', (s) => { s.version = 0; }],
    ['a missing field', (s) => { delete s.leaks; }],
    ['text for gold', (s) => { s.gold = '12'; }],
    ['an unknown phase', (s) => { s.phase = 'shop'; }],
    ['a running wave', (s) => { s.phase = 'wave'; }],
    ['wave 0', (s) => { s.wave = 0; }],
    ['a wave after the last', (s) => { s.wave = WAVES.length + 1; }],
    ['half a wave', (s) => { s.wave = 1.5; }],
    ['level 0', (s) => { s.level = 0; }],
    ['level 9', (s) => { s.level = 9; }],
    ['an empty vault', (s) => { s.castle = 0; }],
    ['an over-full vault', (s) => { s.castle = 101; }],
    ['too few cells', (s) => { s.cells.pop(); }],
    ['cells that are not a list', (s) => { s.cells = { length: SIZE * SIZE }; }],
    ['a null cell', (s) => { s.cells[700] = null; }],
    ['a stone on the entrance', (s) => { s.cells[cellIndex(4, 4)] = -1; }],
    ['a sealed path', (s) => { for (let x = 0; x < SIZE; x++) if (s.cells[cellIndex(x, 10)] === 0) s.cells[cellIndex(x, 10)] = -1; }],
    ['a cell of a missing tower', (s) => { s.cells[s.cells.indexOf(-1)] = 9999; }],
    ['a null tower', (s) => { s.towers[0] = null; }],
    ['an unknown tower', (s) => { s.towers[0].kind = 'Z9'; }],
    ['a tower named after an object method', (s) => { s.towers[0].kind = 'constructor'; }],
    ['a tower off the map', (s) => { s.towers[0].x = -1; }],
    ['a tower off its cell', (s) => { s.towers[0].x = s.towers[0].x === 0 ? 1 : s.towers[0].x - 1; s.towers[0].y = 0; }],
    ['lost damage', (s) => { s.towers[0].totalDamage = null; }],
    ['too many MVP stacks', (s) => { s.towers[0].mvp = 11; }],
    ['an id that will be used again', (s) => { s.nextId = 1; }],
    ['an unknown difficulty', (s) => { s.difficulty = 'toString'; }],
    ['a score below zero', (s) => { s.tests = [-5]; }],
    ['a test without a time', (s) => { s.tests = [5]; s.testTimes = []; }],
    ['a time below zero', (s) => { s.tests = [5]; s.testTimes = [-1]; }],
    ['tests that are not a list', (s) => { s.tests = {}; }],
    ['an unknown wish', (s) => { s.wish = 'X'; }],
    ['a wish for an object method', (s) => { s.wish = { target: 'constructor', strength: 1 }; }],
    ['a wish that is too strong', (s) => { s.wish = { target: 'R', strength: MAX_WISH + 1 }; }],
    ['a wish without strength', (s) => { s.wish = { target: 'R' }; }],
    ['a special tower among the scraps', (s) => { s.scraps = ['silver']; }],
    ['half a repair', (s) => { s.repairs = 0.5; }],
    ['an unknown slate', (s) => { s.slates[0].kind = 'silver'; }],
    ['a slate that is too strong', (s) => { s.slates[0].power = 16; }],
    ['a slate under a stone', (s) => { const i = s.cells.indexOf(-1); s.slates[0].x = i % SIZE; s.slates[0].y = Math.floor(i / SIZE); }],
    ['two slates on one spot', (s) => { s.slates.push({ ...s.slates[0], id: s.nextId++ }); }],
    ['a slate that shares an id', (s) => { s.slates[0].id = s.towers[0].id; }],
  ];
  it.each(broken)('is dropped with %s', (_, change) => {
    const s = played(), replaced = change(s);
    store.set(SAVE, JSON.stringify(replaced === undefined ? s : replaced));
    expect(loadGame()).toBeNull();
    expect(store.has(SAVE)).toBe(false);
  });
  it('from before difficulties and slates goes on as a Normal game', () => {
    const { difficulty: _d, tests: _t, slates: _s, scraps: _c, wish: _w, repairs: _r, ...old } = played();
    store.set(SAVE, JSON.stringify(old));
    expect(loadGame()).toMatchObject({ wave: old.wave, difficulty: 'normal', tests: [], slates: [], scraps: [], wish: null, repairs: 0 });
  });
  it('from when a wish was only a gem type keeps the wish', () => {
    store.set(SAVE, JSON.stringify({ ...played(), wish: 'R' }));
    expect(loadGame()).toMatchObject({ wish: { target: 'R', strength: 1 } });
  });
  it.each([1, 15, 49, 50])('from the last version goes on at wave %i', (wave) => {
    store.set(SAVE, JSON.stringify({ ...played(), wave, wish: null, tests: [120, 4000], testTimes: undefined }));
    expect(loadGame()).toMatchObject({ wave, wish: null, tests: [120, 4000], testTimes: [null, null] });
  });
  it.each([{ kind: 'crown', power: 15 }, { kind: 'gale', power: 2 }] as const)('comes back with a $kind slate of strength $power', (change) => {
    const s = played();
    Object.assign(s.slates[0], change);
    store.set(SAVE, JSON.stringify({ ...s, wish: { target: 'serpent', strength: MAX_WISH } }));
    expect(loadGame()).toMatchObject({ slates: [change], wish: { target: 'serpent', strength: MAX_WISH } });
  });
  it('is dropped when cut short, at any length', () => {
    for (let n = 0; n < PLAYED.length; n += 97) {
      store.set(SAVE, PLAYED.slice(0, n));
      expect(loadGame()).toBeNull();
      expect(store.has(SAVE)).toBe(false);
    }
  });
});

const finished = (seed: number, change: Partial<GameState>): GameState => ({ ...newState(seed), phase: 'lost', castle: 0, wave: 10, kills: 50, ...change });

describe('personal records', () => {
  it('ranks wins by vault HP, then losses by wave and kills', () => {
    recordResult(finished(1, { wave: 20, kills: 100 }));
    recordResult(finished(2, { wave: 20, kills: 150 }));
    recordResult(finished(3, { wave: 30, kills: 90 }));
    recordResult(finished(4, { phase: 'won', wave: 50, castle: 10, kills: 500 }));
    recordResult(finished(5, { phase: 'won', wave: 50, castle: 60, kills: 400 }));
    expect(results().map((r) => r.seed)).toEqual([5, 4, 3, 2, 1]);
  });
  it('ranks a win on a harder level above one with more vault HP', () => {
    recordResult(finished(1, { phase: 'won', wave: 50, castle: 90 }));
    recordResult(finished(2, { phase: 'won', wave: 50, castle: 5, difficulty: 'hard' }));
    recordResult(finished(3, { wave: 40, difficulty: 'extreme' }));
    expect(results().map((r) => [r.seed, r.difficulty])).toEqual([[2, 'hard'], [1, 'normal'], [3, 'extreme']]);
  });
  it('says when a game is the best, and gives a tie to the older one', () => {
    expect(recordResult(finished(1, {})).best).toBe(true);
    expect(recordResult(finished(2, {})).best).toBe(false);
    expect(recordResult(finished(3, { wave: 9, kills: 999 })).best).toBe(false);
    expect(recordResult(finished(4, { wave: 11 })).best).toBe(true);
  });
  it('lists the same finished game once, with the same answer', () => {
    const game = finished(1, {});
    const first = recordResult(game);
    expect(recordResult(game)).toEqual(first);
    expect(results()).toEqual([first.record]);
  });
  it('keeps the ten best', () => {
    for (let i = 1; i <= 14; i++) recordResult(finished(i, { wave: i }));
    expect(results().map((r) => r.wave)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5]);
    expect(recordResult(finished(99, { wave: 1 })).best).toBe(false);
    expect(results()).toHaveLength(10);
  });
  it('skips damaged entries and keeps the good ones', () => {
    const { record } = recordResult(finished(1, {}));
    store.set(RESULTS, JSON.stringify([null, 3, { ...record, wave: 'x' }, { ...record, date: 'soon' }, record]));
    expect(results()).toEqual([record]);
    for (const text of ['{', '{}', 'null', '7']) {
      store.set(RESULTS, text);
      expect(results()).toEqual([]);
    }
  });
});

describe('storage that fails', () => {
  const fail = () => { throw new Error('QuotaExceededError'); };

  it('never throws when it is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail });
    saveGame(newState(1));
    clearGame();
    expect(loadGame()).toBeNull();
    expect(results()).toEqual([]);
    expect(recordResult(finished(1, {}))).toMatchObject({ record: { seed: 1 }, best: false });
  });
  it('keeps the older data when it is full', () => {
    saveGame(newState(1));
    recordResult(finished(1, {}));
    vi.stubGlobal('localStorage', { ...localStorage, setItem: fail });
    saveGame(newState(2));
    expect(loadGame()?.seed).toBe(1);
    expect(recordResult(finished(2, { wave: 40 })).best).toBe(true);
    expect(results().map((r) => r.seed)).toEqual([1]);
  });
});
