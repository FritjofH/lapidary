import { expect, it } from 'vitest';
import { SIZE } from '../src/data/balance';
import { dirtMask, FINE, MASK_SIZE, pondMask, shadeMask } from '../src/render/dirt';
import { POND, ROCK } from '../src/sim/board';
import { cellIndex, findRoute } from '../src/sim/grid';

const at = (mask: Float32Array, x: number, y: number) => mask[Math.floor((y + 0.5) * FINE) * MASK_SIZE + Math.floor((x + 0.5) * FINE)];

it('wears dirt along the whole walk and leaves far grass alone', () => {
  const route = findRoute(new Array<number>(SIZE * SIZE).fill(0))!, mask = dirtMask(route);
  for (const p of route) expect(at(mask, p.x, p.y)).toBe(1);
  expect(at(mask, 10, 28)).toBe(0);
});

it('moves the dirt when a wall moves the walk', () => {
  const cells = new Array<number>(SIZE * SIZE).fill(0), before = dirtMask(findRoute(cells)!);
  for (let x = 1; x < 9; x++) cells[cellIndex(x, 11)] = -1;
  const route = findRoute(cells)!, after = dirtMask(route);
  expect(at(before, 4, 11)).toBe(1);
  expect(at(after, 4, 11)).toBe(0);
  for (const p of route) expect(at(after, p.x, p.y)).toBe(1);
});

it('shades only cells with something on them', () => {
  const cells = new Array<number>(SIZE * SIZE).fill(0);
  cells[cellIndex(10, 10)] = -1;
  const mask = shadeMask(cells);
  expect(at(mask, 10, 10)).toBe(1);
  expect(at(mask, 13, 10)).toBe(0);
});

it('has water only in ponds, and no shade on it', () => {
  const cells = new Array<number>(SIZE * SIZE).fill(0);
  cells[cellIndex(10, 10)] = POND;
  cells[cellIndex(20, 10)] = ROCK;
  expect([[10, 10], [11, 10], [20, 10]].map(([x, y]) => at(pondMask(cells), x, y) > 0.25)).toEqual([true, false, false]);
  expect([at(shadeMask(cells), 10, 10), at(shadeMask(cells), 20, 10)]).toEqual([0, 1]);
});
