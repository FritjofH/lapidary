import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, expect, it } from 'vitest';
import type { CreepKind } from '../src/data/waves';
import { art } from '../src/render/assets';
import { faceAhead } from '../src/render/creatures';

/** A bone at the front and one at the back of each model the game ships. */
const ENDS: Record<CreepKind, [model: string, front: string, back: string]> = {
  normal: ['Spider', 'Head', 'Abdomen'], swarm: ['Rat', 'Head', 'Tail7'], fast: ['Snake_angry', 'Neck', 'Tail3'], armored: ['Crab', 'EyebrowL', 'Body'],
  warded: ['Frog', 'Head', 'Hips'], flying: ['Wasp', 'Head', 'Abdomen3'], boss: ['Trex', 'Head', 'Tail5'], test: ['Trex', 'Head', 'Tail5'],
};

beforeAll(async () => {
  const file = readFileSync('public/art/units.glb');
  art.addModels(await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, ''));
});

function lookOf(kind: CreepKind) {
  const [name, front, back] = ENDS[kind], model = art.model(name)!;
  model.updateWorldMatrix(true, true);
  const find = (bone: string) => {
    let at: Vector3 | null = null;
    // Names that several models share get a number at the end.
    model.traverse((o) => { if (!at && o.name.replace(/_\d+$/, '') === bone) at = o.getWorldPosition(new Vector3()); });
    return faceAhead(kind, at!);
  };
  return find(front).sub(find(back)).setY(0).normalize();
}

it.each((Object.keys(ENDS) as CreepKind[]).filter((k) => k !== 'armored'))('%s creeps look where they are going', (kind) => {
  expect(lookOf(kind).x).toBeGreaterThan(0.75);
});

it('crabs walk sideways', () => {
  // Measured by the left eyebrow, which sits off centre.
  expect(Math.abs(lookOf('armored').z)).toBeGreaterThan(0.6);
});
