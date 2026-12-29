import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CASTLE_HP, MEDALS, TESTS } from '../src/data/balance';
import { DIFFICULTY_ORDER } from '../src/data/difficulty';
import { extraAfter, PACKRAT, testWave } from '../src/data/waves';
import { bestTests, history, remember, testResults, type Played } from '../src/history';
import { loadGame, saveGame } from '../src/save';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import { Combat, type CombatEvent } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { Track } from '../src/sim/grid';
import { newState } from '../src/sim/state';

const top = MEDALS[0].gold.score;

/** A game in the middle of the fight that follows `wave`. */
function inExtra(wave: number): Game {
  const { game: g } = autoplay(2, 'planner', wave - 1);
  g.state.castle = CASTLE_HP;
  while (g.state.phase !== 'ready') g.dispatch(nextMove(g, 'planner')!);
  g.dispatch({ type: 'startWave' });
  while (g.extra === null) { g.state.castle = CASTLE_HP; g.tick(); }
  while (g.combat!.creeps.length === 0) g.tick();
  return g;
}

describe('killing the colossus', () => {
  it('takes exactly the damage of a gold medal', () => TESTS.forEach((wave, i) => expect(testWave(wave).hp).toBe(MEDALS[i].gold.score)));
  it('earns the gold medal, keeps the time, and leaves the statistics alone', () => {
    const g = inExtra(TESTS[0]), { gold, kills } = g.state, c = g.combat!.creeps[0];
    // Nearly all of the damage is done already.
    c.hp = 1; g.combat!.testScore = top - 1;
    for (let i = 0; g.testing; i++) { expect(i).toBeLessThan(30 * 200); g.tick(); }
    expect(g.state.tests).toEqual([top]);
    expect(g.state.testTimes[0]).toBeGreaterThan(0);
    expect(g.state.gold - gold).toBe(MEDALS[0].gold.gold);
    expect(g.state.kills).toBe(kills);
  });
  it('keeps no time when it walks out alive', () => {
    const g = inExtra(TESTS[0]);
    g.combat!.fighters.length = 0;
    while (g.testing) g.tick();
    expect(g.state.testTimes).toEqual([null]);
  });
});

describe('the Packrat', () => {
  const lone = (difficulty: (typeof DIFFICULTY_ORDER)[number] = 'normal') => {
    const game = new Game(1), fight = new Combat(game.state, extraAfter(PACKRAT.after, difficulty)!, new Track(game.route));
    fight.tick();
    return { s: game.state, fight, rat: fight.creeps[0] };
  };
  const lap = (fight: Combat) => { const from = fight.creeps[0].lap; while (fight.creeps[0].lap === from) fight.tick(); };

  it('comes once, after its own wave', () => {
    const after = Array.from({ length: 120 }, (_, i) => i + 1).filter((n) => extraAfter(n, 'normal')?.kind === 'packrat');
    expect(after).toEqual([PACKRAT.after]);
    expect(TESTS).not.toContain(PACKRAT.after);
  });
  it('raids the vault, heals a little, loses armour, and starts over', () => {
    const { s, fight, rat } = lone(), { armor } = rat;
    rat.hp = rat.maxHp / 2;
    lap(fight);
    expect(s.castle).toBe(CASTLE_HP - PACKRAT.leak);
    expect(rat.hp).toBeCloseTo(rat.maxHp * (0.5 + PACKRAT.heal));
    expect(rat.armor).toBeLessThan(armor);
    expect(rat.dist).toBeLessThan(1);
    expect(fight.done).toBe(false);
  });
  it('stops healing after a few laps, and never has more than all of its health', () => {
    const { s, fight, rat } = lone();
    lap(fight);
    expect(rat.hp).toBe(rat.maxHp);
    for (let i = 1; i < PACKRAT.heals; i++) lap(fight);
    rat.hp = 100;
    s.castle = CASTLE_HP;
    lap(fight);
    expect(rat.hp).toBe(100);
  });
  it('does not keep a weak maze busy for ever', () => {
    // The slowest of the bot's games, on a path of 313 cells.
    const { game: g } = autoplay(1, 'planner', PACKRAT.after - 1, 'easy');
    while (g.state.phase !== 'ready') g.dispatch(nextMove(g, 'planner')!);
    g.dispatch({ type: 'startWave' });
    while (g.extra === null) g.tick();
    const chase = g.combat!;
    while (g.extra) g.tick();
    expect(chase.seconds).toBeLessThan(12 * 60);
  });
  it('runs until the vault is empty when nothing stops it', () => {
    const g = inExtra(PACKRAT.after);
    const rat = g.combat!.creeps[0];
    while (g.state.phase === 'wave') { rat.hp = rat.maxHp; g.tick(); }
    expect(g.state.phase).toBe('lost');
  });
  it('pays when it dies, and then the next wave comes', () => {
    const g = inExtra(PACKRAT.after), { gold, kills } = g.state;
    g.combat!.creeps[0].hp = 1;
    while (g.state.phase === 'wave') { g.state.castle = CASTLE_HP; g.tick(); }
    expect(g.state.gold).toBeGreaterThanOrEqual(gold + extraAfter(PACKRAT.after, 'normal')!.bounty);
    expect(g.state.kills).toBe(kills + 1);
    expect(g.state.wave).toBe(PACKRAT.after + 1);
  });
  it('is tougher on harder games', () => {
    const hp = DIFFICULTY_ORDER.map((d) => extraAfter(PACKRAT.after, d)!.hp);
    expect(hp).toEqual([...hp].sort((a, b) => a - b));
    expect(new Set(hp).size).toBe(hp.length);
  });
  it('tells of every raid once', () => {
    const { fight } = lone(), raids: CombatEvent[] = [];
    for (let i = 0; i < 2; i++) { lap(fight); raids.push(...fight.events.splice(0).filter((e) => e.type === 'leak')); }
    expect(raids).toEqual([{ type: 'leak', damage: PACKRAT.leak, again: true }, { type: 'leak', damage: PACKRAT.leak, again: true }]);
  });
});

describe('times of killed colossi', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const played = (score: number, time?: number | null): Played => ({
    date: '2026-12-29T10:00:00Z', seed: 1, won: false, wave: 20, castle: 0, kills: 1, leaks: 1, tally: { made: {}, damage: {}, leaks: {} },
    tests: [score], ...(time !== undefined && { testTimes: [time] }),
  });

  it('decide between two kills, and beat a high score from when it could not be killed', () => {
    expect(bestTests([played(top, 40), played(top, 30), played(top * 9)])[0]).toMatchObject({ score: top, time: 30 });
    expect(bestTests([played(top - 1, null), played(top - 9, null)])[0].score).toBe(top - 1);
  });
  it('are remembered, and a faster kill is a new best', () => {
    const lost = (seed: number, time: number) => ({ ...newState(seed), phase: 'lost' as const, castle: 0, wave: 20, tests: [top], testTimes: [time] });
    remember(lost(1, 40));
    const faster = lost(2, 25);
    remember(faster);
    expect(history()[1].testTimes).toEqual([25]);
    expect(testResults(faster)).toEqual([{ wave: TESTS[0], score: top, time: 25, best: true }]);
  });
  it('are filled in for a game saved before there were any', () => {
    const { testTimes: _t, ...old } = { ...autoplay(2, 'planner', TESTS[0]).game.state };
    store.set('lapidary.save', JSON.stringify(old));
    expect(loadGame()!.testTimes).toEqual([null]);
    saveGame(loadGame()!);
    expect(loadGame()!.testTimes).toEqual([null]);
  });
});
