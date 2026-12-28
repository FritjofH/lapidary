import { Scene } from 'three';
import { expect, it } from 'vitest';
import { SIZE } from '../src/data/balance';
import { StoneView } from '../src/render/stones';

it('shows no stones of the last game when a new one starts empty', () => {
  const view = new StoneView(new Scene()), empty = new Array<number>(SIZE * SIZE).fill(0);
  view.sync(empty.with(40, -1).with(41, -1));
  expect(view.pool.mesh.count).toBe(2);
  view.clear();
  view.sync(empty);
  expect(view.pool.mesh.count).toBe(0);
});
