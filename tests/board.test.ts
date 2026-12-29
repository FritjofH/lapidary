import { describe, expect, it } from 'vitest';
import { SIZE } from '../src/data/balance';
import { autoplayOn } from '../src/sim/autoplay';
import { CLASSIC, emptyCells, inside, POND, ROCK } from '../src/sim/board';
import { brokenRules } from '../src/sim/check';
import { Game } from '../src/sim/game';
import { findRoute, pathLength } from '../src/sim/grid';
import { boardOf, makeBoard } from '../src/sim/makeBoard';

const numbers = Array.from({ length: 400 }, (_, i) => Math.imul(i, 0x9e3779b1) >>> 0);
const boards = numbers.map(makeBoard);
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('A board made from a number', () => {
  it('is the same every time, and another one for another number', () => {
    expect(makeBoard(77)).toEqual(makeBoard(77));
    expect(new Set(boards.map((b) => JSON.stringify(b.waypoints))).size).toBe(boards.length);
    expect(boards).not.toContain(CLASSIC);
  });

  it('has seven points on the board, with room round each', () => {
    for (const { waypoints: w } of boards) {
      expect(w).toHaveLength(7);
      expect(w.every((p) => inside(p.x - 3, p.y - 3) && inside(p.x + 3, p.y + 3))).toBe(true);
      expect(w.every((p, i) => w.every((q, j) => i === j || far(p, q) >= 9))).toBe(true);
    }
  });

  it('can be walked, about as far as the classic one', () => {
    const classic = pathLength(findRoute(emptyCells(CLASSIC))!);
    for (const b of boards) {
      const walk = pathLength(findRoute(emptyCells(b), b)!);
      expect(walk).toBeGreaterThan(classic * 0.9);
      expect(walk).toBeLessThan(classic * 1.35);
    }
  });

  it('has rocks and ponds, which leave most of it free', () => {
    for (const { blocked, waypoints } of boards) {
      expect(new Set(blocked.values())).toEqual(new Set([ROCK, POND]));
      expect(blocked.size).toBeLessThan(SIZE * SIZE * 0.08);
      for (const i of blocked.keys()) expect(waypoints.every((w) => far(w, { x: i % SIZE, y: Math.floor(i / SIZE) }) > 3)).toBe(true);
    }
  });
});

describe('An expedition', () => {
  it('is played on its own board by its own rules', () => {
    const game = Game.expedition(5, 'normal', numbers[3]), { state: s } = game, [rock] = boardOf(s).blocked.keys(), at = { x: rock % SIZE, y: Math.floor(rock / SIZE) };
    expect(boardOf(s)).toEqual(boards[3]);
    expect(game.dispatch({ type: 'place', ...at })).toBe('Something already stands there.');
    expect(game.dispatch({ type: 'removeStone', ...at })).toBe('There is no stone there.');
    expect(game.dispatch({ type: 'place', ...boards[3].waypoints[2] })).toMatch(/clear/);
    expect(brokenRules(game)).toEqual([]);
    s.cells[rock] = 0;
    expect(brokenRules(game)).not.toEqual([]);
  });

  it('can be played by a bot from start to end', () => {
    for (const i of [1, 2, 3]) expect(autoplayOn(Game.expedition(i, 'normal', numbers[i]), 'expert', 16).wave).toBeGreaterThan(10);
  });
});
