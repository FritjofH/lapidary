import { SIZE, type Point } from '../data/balance';
import { boardWith, cellIndex, CLASSIC, emptyCells, inside, POND, ROCK, type Board } from './board';
import { hypot } from './exact';
import { allConnected, findRoute, pathLength } from './grid';
import { random, type GameState } from './state';

type Dice = { rng: number };
const between = (dice: Dice, min: number, max: number) => min + Math.floor(random(dice) * (max - min + 1));
const distance = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y);

/** Cells between a point and the edge: the ends lie near one, checkpoints have room for a maze round them. */
const END_MARGIN = 3, END_REACH = 6, CHECK_MARGIN = 6;
const CHECKPOINTS = 5;
/** Least distance between any two points, and between two that follow each other. */
const APART = 9, LEG = 11;
/** How long the flight may be, and how much longer the walk of an empty board. On the classic board: 112, and nothing. */
const FLIGHT = { min: 104, max: 122 }, DETOUR = 1.2;
/** Free cells round every point. */
const CLEARING = 3;
const ROCKS = { clumps: [4, 7], cells: [2, 6] }, PONDS = { clumps: [1, 3], cells: [7, 14] };
const TRIES = 1000, POINT_TRIES = 60;

/** A spot near a random edge. */
function endPoint(dice: Dice): Point {
  const along = between(dice, END_MARGIN, SIZE - 1 - END_MARGIN), deep = between(dice, END_MARGIN, END_REACH), side = between(dice, 0, 3);
  const across = side % 2 ? SIZE - 1 - deep : deep;
  return side < 2 ? { x: along, y: across } : { x: across, y: along };
}

const checkpoint = (dice: Dice): Point => ({ x: between(dice, CHECK_MARGIN, SIZE - 1 - CHECK_MARGIN), y: between(dice, CHECK_MARGIN, SIZE - 1 - CHECK_MARGIN) });

function points(dice: Dice): Point[] | null {
  const list = [endPoint(dice)], fits = (p: Point) => list.every((o) => distance(o, p) >= APART) && distance(list[list.length - 1], p) >= LEG;
  for (let tries = 0; list.length < CHECKPOINTS + 2; tries++) {
    if (tries === POINT_TRIES) return null;
    const p = list.length <= CHECKPOINTS ? checkpoint(dice) : endPoint(dice);
    if (fits(p)) list.push(p);
  }
  const flight = pathLength(list);
  return flight >= FLIGHT.min && flight <= FLIGHT.max ? list : null;
}

/** Points and patches cover little of the board, so a free spot is found soon. */
function spot(dice: Dice, isFree: (p: Point) => boolean): Point {
  for (;;) {
    const p = { x: between(dice, 0, SIZE - 1), y: between(dice, 0, SIZE - 1) };
    if (isFree(p)) return p;
  }
}

/** Grows a patch of cells from one spot, away from all points. */
function patch(dice: Dice, size: number, isFree: (p: Point) => boolean): Point[] {
  const cells = [spot(dice, isFree)];
  for (let tries = 0; cells.length < size && tries < size * 6; tries++) {
    const from = cells[between(dice, 0, cells.length - 1)], [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][between(dice, 0, 3)];
    const next = { x: from.x + dx, y: from.y + dy };
    if (isFree(next) && !cells.some((c) => c.x === next.x && c.y === next.y)) cells.push(next);
  }
  return cells;
}

function obstacles(dice: Dice, waypoints: readonly Point[]) {
  const blocked = new Map<number, number>();
  const isFree = (p: Point) => inside(p.x, p.y) && !blocked.has(cellIndex(p.x, p.y)) && waypoints.every((w) => distance(w, p) > CLEARING);
  for (const [value, { clumps, cells }] of [[POND, PONDS], [ROCK, ROCKS]] as const)
    for (let n = between(dice, clumps[0], clumps[1]); n > 0; n--)
      for (const p of patch(dice, between(dice, cells[0], cells[1]), isFree)) blocked.set(cellIndex(p.x, p.y), value);
  return blocked;
}

function isFair(board: Board): boolean {
  const cells = emptyCells(board);
  return allConnected(cells, board) && pathLength(findRoute(cells, board)!) <= board.air.length * DETOUR;
}

/** Dice for one try. The numbers are stirred well: `random` takes all dice through one long circle, and close ones would soon throw alike. */
function diceFor(number: number, attempt: number): Dice {
  let n = (number + Math.imul(attempt, 0x6a09e667)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return { rng: (n ^ (n >>> 15)) >>> 0 };
}

/** The board that belongs to a number. It is worked out with whole numbers and exact functions only: the relay has to get the same one. */
export function makeBoard(number: number): Board {
  for (let i = 0; i < TRIES; i++) {
    const dice = diceFor(number, i), waypoints = points(dice), board = waypoints && boardWith(waypoints, obstacles(dice, waypoints));
    if (board && isFair(board)) return board;
  }
  return CLASSIC;
}

let last: { number: number; board: Board } | null = null;

export function boardOf({ expedition }: Pick<GameState, 'expedition'>): Board {
  if (!expedition) return CLASSIC;
  if (last?.number !== expedition.board) last = { number: expedition.board, board: makeBoard(expedition.board) };
  return last.board;
}
