import { describe, expect, it } from 'vitest';
import { autoplay } from '../src/sim/autoplay';
import { nextMove } from '../src/sim/bot';
import { brokenRules } from '../src/sim/check';
import { fingerprint } from '../src/sim/fingerprint';
import { Game } from '../src/sim/game';
import { as, gemsPerRound, ownGems } from '../src/sim/seats';

/** Lets the bot of one player finish the round, up to the start of the wave. */
function finish(game: Game, seat: number) {
  as(game.state, seat, () => { while (!game.state.seats![seat].go && game.state.phase !== 'wave') expect(game.dispatch(nextMove(game, 'naive')!)).toBeNull(); });
}
const kinds = (game: Game, seat: number) => as(game.state, seat, () => ownGems(game.state).map((t) => t.kind));
const placeAll = (game: Game, seat: number, y: number) => {
  for (let i = 0; i < gemsPerRound(game.state); i++) expect(game.dispatchAs(seat, { type: 'place', x: 1 + i, y })).toBeNull();
};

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
