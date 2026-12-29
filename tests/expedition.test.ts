import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RELIC_IDS, type RelicId } from '../src/data/relics';
import { GEM_NAMES } from '../src/data/towers';
import { history, remember, testResults } from '../src/history';
import { PROTOCOL } from '../src/net/messages';
import { judgeAlone, judgeExpedition, readEntry, taped, type Tape } from '../src/net/scores';
import { loadGame, recordResult, results, saveGame } from '../src/save';
import { nextMove } from '../src/sim/bot';
import { fingerprint } from '../src/sim/fingerprint';
import { Game } from '../src/sim/game';
import { veinOf } from '../src/sim/relics';
import { Recorder } from '../src/tape';
import { newState } from '../src/sim/state';
import { lastMode } from '../src/ui/newGamePage';
import { relicCost } from '../src/ui/relicPanel';

vi.mock('../src/ui/dom', () => ({ h: () => null, markup: () => null, openPage: () => () => {}, pageIsOpen: () => false }));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const SEED = 5, BOARD = 777;
/** Plays until a wave, or until a relic has to be chosen when `stopAt` asks for that. */
function play(game: Game, stopAt: number, atOffer = false): Tape {
  const tape: Tape = { ticks: 0, moves: [] };
  while (!['won', 'lost'].includes(game.state.phase) && game.state.wave < stopAt) {
    if (atOffer && game.state.expedition?.offer) break;
    const c = nextMove(game, 'expert');
    if (c) { tape.moves.push(taped(tape.ticks, c)); expect(game.dispatch(c)).toBeNull(); }
    else { game.tick(); tape.ticks++; }
  }
  return tape;
}
const long = Game.expedition(SEED, 'normal', BOARD), tape = play(long, 23);
const copy = (t: Tape): Tape => JSON.parse(JSON.stringify(t));
const relicMoves = (t: Tape) => t.moves.filter(([, m]) => m.type === 'relic');

describe('an expedition on the toplist', () => {
  it('ends the same when the relay plays it again', () => {
    expect(relicMoves(tape)).toHaveLength(2);
    const { wave, kills, castle } = long.state;
    expect(judgeExpedition(SEED, 'normal', BOARD, tape)!.row).toMatchObject({ won: false, wave, kills, castle, endless: 0 });
  });

  it('is another game on another board, or on the classic one', () => {
    const { game } = judgeExpedition(SEED, 'normal', BOARD, tape)!;
    expect(judgeExpedition(SEED, 'normal', BOARD + 1, tape)?.game).not.toBe(game);
    expect(judgeAlone(SEED, 'normal', tape)?.game).not.toBe(game);
  });

  it('gets no further with a relic that was not on offer, or one that is made up', () => {
    const at = Game.expedition(SEED, 'normal', BOARD);
    play(at, 23, true);
    const { offer } = at.state.expedition!;
    for (const relic of [RELIC_IDS.find((id) => !offer!.includes(id))!, 'constructor' as RelicId, 'crown' as RelicId]) {
      const forged = copy(tape);
      (relicMoves(forged)[0][1] as unknown as { relic: string }).relic = relic;
      // No gem can be placed before a proper choice, so the game stands still there.
      expect(judgeExpedition(SEED, 'normal', BOARD, forged)?.row.wave ?? 0, relic).toBeLessThanOrEqual(at.state.wave);
    }
  });

  it('is only read with a proper board', () => {
    const good = { v: PROTOCOL, kind: 'expedition', name: 'Anna', seed: 7, difficulty: 'normal', board: 9, tape: { ticks: 5, moves: [] } };
    expect(readEntry(JSON.stringify(good))).toEqual(good);
    for (const board of [undefined, -1, 1.5, 2 ** 32, '9', null]) expect(readEntry(JSON.stringify({ ...good, board })), String(board)).toBeNull();
  });
});

it('an expedition ends exactly as it always did', () => {
  // A change here means that games already begun are judged differently: see SAME_RULES_SINCE in `src/net/scores.ts`.
  expect(fingerprint(long.state)).toMatchInlineSnapshot(`"ea2c97b7"`);
});

describe('a saved expedition', () => {
  const atOffer = Game.expedition(SEED, 'normal', BOARD), moves = play(atOffer, 23, true);
  const saved = () => JSON.parse(JSON.stringify(atOffer.state)) as typeof atOffer.state;

  it('comes back with an open choice, and plays on the same', () => {
    expect(atOffer.state.expedition!.offer).toHaveLength(3);
    saveGame(saved());
    const loaded = Game.load(loadGame()!), other = Game.load(saved());
    expect(loaded.state).toEqual(atOffer.state);
    play(loaded, 13);
    play(other, 13);
    expect(loaded.state).toEqual(other.state);
  });

  it('keeps its moves for the toplist', () => {
    const recorder = Recorder.fresh(''), game = Game.load(saved());
    Object.assign(recorder.tape!, copy(moves));
    recorder.save(game);
    expect(Recorder.resume('', Game.load(loadGame()!)).tape).toEqual(moves);
  });

  it.each([
    ['another board', { board: BOARD + 1 }], ['no number', { board: 'x' }], ['an unknown relic', { relics: ['crown'] }], ['a relic twice', { relics: ['glass', 'glass'] }],
    ['a made-up offer', { offer: ['toString'] }], ['a strange mark', { known: 'yes' }],
  ])('is refused with %s', (_, change) => {
    const s = saved();
    store.set('lapidary.save', JSON.stringify({ ...s, expedition: { ...s.expedition, ...change } }));
    expect(loadGame()).toBeNull();
  });
});

describe('records', () => {
  const over = (change: object) => ({ ...newState(3), phase: 'lost' as const, castle: 0, wave: 30, kills: 9, leaks: 1, ...change });
  const expedition = { board: 1, relics: [], offer: null };

  it('of expeditions are kept apart from the classic ones', () => {
    const away = over({ expedition, tests: [500], testTimes: [null] }), home = over({ wave: 20, tests: [100], testTimes: [null] });
    for (const s of [away, home]) { remember(s); expect(recordResult(s).best).toBe(true); expect(testResults(s)[0].best).toBe(true); }
    expect([history().map((g) => g.wave), history('expedition').map((g) => g.wave)]).toEqual([[20], [30]]);
    expect([results().map((r) => r.wave), results('expedition').map((r) => r.wave)]).toEqual([[20], [30]]);
  });
});

it('Narrow Vein names the gems it takes', () => {
  const lost = veinOf({ seed: 9 }).map((g) => GEM_NAMES[g]);
  expect(lost).toHaveLength(2);
  for (const name of lost) expect(relicCost({ seed: 9 }, 'vein')).toContain(name);
});

it.each([['expedition', 'expedition'], [null, 'classic'], ['constructor', 'classic']])('remembers the kind of game: %s gives %s', (stored, mode) => {
  if (stored) store.set('lapidary.mode', stored);
  expect(lastMode()).toBe(mode);
});
