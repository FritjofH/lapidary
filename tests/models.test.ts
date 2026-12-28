import { Box3, Scene, Matrix4, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TOWERS } from '../src/data/towers';
import { KIND_INFO, type CreepKind } from '../src/data/waves';
import { Herd } from '../src/render/creatures';
import { FIGURES } from '../src/render/figures';
import { buildTower, tierOf } from '../src/render/gemMeshes';

describe('tower models', () => {
  it.each(Object.keys(TOWERS))('builds %s, no wider than the room between two walks', (kind) => {
    const { root, height } = buildTower(TOWERS[kind]), size = new Box3().setFromObject(root).getSize(new Vector3());
    expect(height).toBeGreaterThan(0.5);
    expect(Math.max(size.x, size.z)).toBeLessThan(1.7);
  });
  it('gives every special tower, and only those, a figure', () => {
    expect(Object.keys(FIGURES).sort()).toEqual(Object.keys(TOWERS).filter((k) => !TOWERS[k].gem).sort());
  });
  it('counts how deep a recipe goes', () => {
    expect(['R1', 'silver', 'silverKnight', 'kohinoor'].map(tierOf)).toEqual([0, 1, 2, 4]);
  });
});

it.each(Object.keys(KIND_INFO) as CreepKind[])('draws %s creeps walking and falling without any art loaded', (kind) => {
  const herd = new Herd(kind, 2, new Scene());
  herd.begin();
  herd.walk(new Matrix4(), 3.7, new Color());
  herd.die(new Matrix4(), 0.5, new Color());
  herd.end();
  expect(herd.pool.mesh.count).toBe(2);
});
