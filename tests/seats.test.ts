import { describe, expect, it } from 'vitest';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import { brokenRules } from '../src/sim/check';
import { fingerprint } from '../src/sim/fingerprint';
import { Game } from '../src/sim/game';
import { LEVEL_COST } from '../src/data/balance';
import { TOWERS } from '../src/data/towers';
import { waveFor } from '../src/data/waves';
import { as, earn, gemsPerRound, ownGems } from '../src/sim/seats';

/** Lets the bot of one player finish the round, up to the start of the wave. */
function finish(game: Game, seat: number) {
  as(game.state, seat, () => { while (!game.state.seats![seat].go && game.state.phase !== 'wave') expect(game.dispatch(nextMove(game, 'naive')!)).toBeNull(); });
}
const kinds = (game: Game, seat: number) => as(game.state, seat, () => ownGems(game.state).map((t) => t.kind));
const placeAll = (game: Game, seat: number, y: number) => {
  for (let i = 0; i < gemsPerRound(game.state); i++) expect(game.dispatchAs(seat, { type: 'place', x: 1 + i, y })).toBeNull();
};

describe('gold in a game together', () => {
  const purses = (game: Game) => game.state.seats!.map((_, seat) => as(game.state, seat, () => [game.state.gold, game.state.level]));
  it('comes to everyone alike, from every kill', () => {
    const game = Game.together(9, 'normal', 2);
    finish(game, 0); finish(game, 1);
    game.state.towers.forEach((t) => { t.kind = 'silverKnight' in TOWERS ? 'silverKnight' : t.kind; t.mvp = 10; });
    while (game.state.phase === 'wave') { game.combat!.creeps.forEach((c) => { c.hp = Math.min(c.hp, 1); }); game.tick(); }
    const [[a], [b]] = purses(game);
    expect(a).toBe(b);
    earn(game.state, 7);
    expect(purses(game).map(([gold]) => gold)).toEqual([a + 7, a + 7]);
  });
  it('is spent by each for themselves, also on odds', () => {
    const game = Game.together(9, 'normal', 2);
    earn(game.state, 50);
    expect(game.dispatchAs(1, { type: 'upgradeOdds' })).toBeNull();
    expect(purses(game)).toEqual([[50, 1], [50 - LEVEL_COST[0], 2]]);
  });
  it('can be given to another player', () => {
    const game = Game.together(9, 'normal', 3);
    earn(game.state, 30);
    expect(game.dispatchAs(2, { type: 'give', seat: 0, gold: 10 })).toBeNull();
    expect(purses(game).map(([gold]) => gold)).toEqual([40, 30, 20]);
    expect(game.dispatchAs(2, { type: 'give', seat: 0, gold: 21 })).toMatch(/gold/);
    expect(game.dispatchAs(2, { type: 'give', seat: 2, gold: 5 })).not.toBeNull();
    expect(game.dispatchAs(2, { type: 'give', seat: 3, gold: 5 })).not.toBeNull();
    game.leave(1);
    expect(game.dispatchAs(2, { type: 'give', seat: 1, gold: 5 })).not.toBeNull();
    expect(new Game(9).dispatch({ type: 'give', seat: 0, gold: 0 })).not.toBeNull();
  });
});

describe('several players in one game', () => {
  it.each([[2, 5], [3, 4], [4, 3]])('gives each of %i players %i gems of their own', (players, gems) => {
    const game = Game.together(9, 'normal', players);
    for (let seat = 0; seat < players; seat++) placeAll(game, seat, 30 + seat);
    const hands = Array.from({ length: players }, (_, seat) => kinds(game, seat));
    expect(hands.map((h) => h.length)).toEqual(Array(players).fill(gems));
    expect(new Set(hands.map(String)).size).toBe(players);
    expect(brokenRules(game)).toEqual([]);
  });
  it('brings a player the same gems, whatever the others do first', () => {
    const a = Game.together(9, 'normal', 2), b = Game.together(9, 'normal', 2);
    placeAll(a, 0, 30); placeAll(a, 1, 31);
    placeAll(b, 1, 31); placeAll(b, 0, 30);
    expect([kinds(a, 0), kinds(a, 1)]).toEqual([kinds(b, 0), kinds(b, 1)]);
  });
  it('gives the first player the gems of a game alone', () => {
    const alone = new Game(9), together = Game.together(9, 'normal', 2);
    for (let i = 0; i < 5; i++) alone.dispatch({ type: 'place', x: 1 + i, y: 30 });
    placeAll(together, 0, 30);
    expect(kinds(together, 0)).toEqual(alone.state.towers.map((t) => t.kind));
  });
  it('keeps hands off the gems of others', () => {
    const game = Game.together(9, 'normal', 2);
    placeAll(game, 0, 30); placeAll(game, 1, 31);
    const theirs = game.state.towers.find((t) => t.owner === 1)!.id;
    expect(game.dispatchAs(0, { type: 'keep', id: theirs })).toMatch(/your/);
    for (let recipe = 0; recipe < 5; recipe++) expect(game.dispatchAs(0, { type: 'combine', id: theirs, recipe })).toMatch(/all your gems|all the parts/);
    expect(game.dispatchAs(1, { type: 'keep', id: theirs })).toBeNull();
    expect(as(game.state, 0, () => ownGems(game.state).length)).toBe(5);
  });
  it('starts the wave once everyone is ready', () => {
    const game = Game.together(9, 'normal', 3);
    finish(game, 0); finish(game, 2);
    expect(game.combat).toBeNull();
    finish(game, 1);
    expect([game.state.phase, ...game.state.seats!.map((s) => s.phase)]).toEqual(Array(4).fill('wave'));
  });
  it('goes on without someone who is away, and keeps one of their gems', () => {
    const game = Game.together(9, 'normal', 2);
    finish(game, 0);
    game.dispatchAs(1, { type: 'place', x: 1, y: 30 }); game.dispatchAs(1, { type: 'place', x: 2, y: 30 });
    game.skip(1);
    expect(game.state.phase).toBe('wave');
    expect(game.state.towers.map((t) => t.fresh)).toEqual([false, false]);
    expect(brokenRules(game)).toEqual([]);
    game.skip(0);
    expect(game.state.phase).toBe('wave');
  });
  it('goes on for the others when someone leaves, as if they had been fewer', () => {
    const game = Game.together(9, 'normal', 2);
    finish(game, 0);
    game.dispatchAs(1, { type: 'place', x: 1, y: 30 });
    as(game.state, 1, () => { game.state.gold = 31; });
    expect(game.leave(1)).toBeNull();
    expect(game.state.phase).toBe('wave');
    expect(game.combat!.wave.hp).toBe(waveFor(1, 'normal', 1).hp);
    expect(game.state.gold).toBe(31);
    expect(brokenRules(game)).toEqual([]);
    expect(game.leave(1)).not.toBeNull();
    while (game.state.phase === 'wave') game.tick();
    finish(game, 0);
    expect([game.state.wave, game.state.phase]).toEqual([2, 'wave']);
  });
  it('gives those who stay the gems of a smaller team', () => {
    const game = Game.together(9, 'normal', 4);
    placeAll(game, 0, 30);
    game.leave(3);
    expect(gemsPerRound(game.state)).toBe(4);
    placeAll(game, 1, 31);
    expect(as(game.state, 0, () => game.state.phase)).toBe('choose');
    expect(kinds(game, 1)).toHaveLength(4);
    expect(brokenRules(game)).toEqual([]);
  });
  it('can lose someone in the middle of a wave', () => {
    const game = Game.together(9, 'normal', 3);
    [0, 1, 2].forEach((seat) => finish(game, seat));
    game.leave(1);
    expect(game.state.phase).toBe('wave');
    while (game.state.phase === 'wave') game.tick();
    finish(game, 0); finish(game, 2);
    expect(game.state.phase).toBe('wave');
  });
  it('looks the same from every place', () => {
    const copies = [0, 1, 2].map((at) => Game.together(9, 'normal', 3, at));
    for (const g of copies) { placeAll(g, 2, 31); placeAll(g, 0, 30); finish(g, 2); }
    expect(new Set(copies.map((g) => fingerprint(g.state))).size).toBe(1);
    expect(copies.map((g) => g.state.phase)).toEqual(['choose', 'place', 'ready']);
  });
  it.each([2, 3, 4])('holds every rule in a whole game of %i bots', (players) => {
    expect(autoplay(3, 'planner', 25, 'normal', players).wave).toBeGreaterThan(10);
  });
});
