import { Box3, PerspectiveCamera, Scene, Matrix4, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SLATE_KINDS } from '../src/data/slates';
import { TOWERS } from '../src/data/towers';
import { TESTS } from '../src/data/balance';
import { KIND_INFO, testWave, type CreepKind } from '../src/data/waves';
import { Herd } from '../src/render/creatures';
import { CreepView } from '../src/render/creeps';
import { FIGURES } from '../src/render/figures';
import { buildTower, tierOf } from '../src/render/gemMeshes';
import { buildSlate } from '../src/render/slates';
import { Combat } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { Track } from '../src/sim/grid';
import { towerIcon } from '../src/ui/icons';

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

it.each(SLATE_KINDS)('builds a flat %s slate that fits its cell, in one draw call', (kind) => {
  for (const power of [2, 6, 10, 15]) {
    const model = buildSlate(kind, power), size = new Box3().setFromObject(model).getSize(new Vector3());
    expect(size.y).toBeLessThan(0.12);
    expect(Math.max(size.x, size.z)).toBeGreaterThan(0.85);
    expect(Math.max(size.x, size.z)).toBeLessThan(1);
    expect(model.children).toHaveLength(1);
  }
  expect(towerIcon(kind)).toContain('svg');
});

it.each(Object.keys(KIND_INFO) as CreepKind[])('draws %s creeps walking and falling without any art loaded', (kind) => {
  const herd = new Herd(kind, 2, new Scene());
  herd.begin();
  herd.walk(new Matrix4(), 3.7, new Color());
  herd.die(new Matrix4(), 0.5, new Color());
  herd.end();
  expect(herd.pool.mesh.count).toBe(2);
});

it.each(Object.keys(KIND_INFO) as CreepKind[])('has room for %s creeps on the board', (kind) => {
  const game = new Game(1), combat = new Combat(game.state, { ...testWave(TESTS[0]), kind }, new Track(game.route));
  for (let i = 0; i < 60; i++) combat.tick();
  expect(combat.creeps).toHaveLength(1);
  expect(() => new CreepView(new Scene()).update(combat.creeps, 0, 0.1, new PerspectiveCamera())).not.toThrow();
});
