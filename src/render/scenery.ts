import * as THREE from 'three';
import { SIZE } from '../data/balance';
import { blowWind, Props, type PropStyle } from './foliage';
import { groundHeight } from './ground';
import { hash } from './noise';

const HALF = SIZE / 2;

interface Growth { name: string; style: PropStyle; count: number; near: number; far: number; size: [number, number]; front?: boolean }

/** `near` and `far` are distances from the board's edge. Tall things stay off the camera's side unless `front` is set. */
const GROWTH: Growth[] = [
  { name: 'CommonTree_1', style: { width: 5, sway: 0.006, shadows: true, tint: [1.3, 1.7, 1.4] }, count: 26, near: 3, far: 30, size: [0.8, 1.35] },
  { name: 'CommonTree_2', style: { width: 5, sway: 0.006, shadows: true, tint: [1.05, 1.5, 1.5] }, count: 26, near: 3, far: 30, size: [0.8, 1.35] },
  { name: 'CommonTree_3', style: { width: 4.6, sway: 0.006, shadows: true, tint: [1.7, 1.75, 1.1] }, count: 30, near: 3, far: 30, size: [0.8, 1.3] },
  { name: 'CherryBlossom_1', style: { width: 7, sway: 0.004, shadows: true, tint: [1.55, 1.5, 0.95] }, count: 3, near: 4, far: 13, size: [0.75, 1] },
  { name: 'CherryBlossom_2', style: { width: 7, sway: 0.004, shadows: true, tint: [1.55, 1.5, 0.95] }, count: 3, near: 4, far: 13, size: [0.75, 1] },
  { name: 'Bush_Common', style: { width: 1.9, sway: 0.02, shadows: true, tint: [0.95, 2, 1.6] }, count: 14, near: 1.4, far: 22, size: [0.6, 1.2], front: true },
  { name: 'Bush_Large_Flowers', style: { width: 2.6, sway: 0.02, shadows: true }, count: 22, near: 1.8, far: 20, size: [0.6, 1.1], front: true },
  { name: 'Rock_Big_1', style: { width: 4, shadows: true }, count: 9, near: 3, far: 26, size: [0.6, 1.5] },
  { name: 'Rock_Big_2', style: { width: 4, shadows: true }, count: 9, near: 3, far: 26, size: [0.6, 1.5] },
  { name: 'Rock_Medium_3', style: { width: 1.6, shadows: true }, count: 34, near: 0.9, far: 16, size: [0.4, 1.3], front: true },
  { name: 'Fern_1', style: { width: 1.3, sway: 0.04 }, count: 24, near: 1, far: 18, size: [0.6, 1.2], front: true },
  { name: 'Mushroom_RedCap', style: { width: 0.7 }, count: 16, near: 0.9, far: 9, size: [0.6, 1.3], front: true },
  { name: 'Flower_1_Group', style: { width: 0.9, sway: 0.05 }, count: 20, near: 0.8, far: 14, size: [0.6, 1.2], front: true },
  { name: 'Flower_2_Group', style: { width: 0.9, sway: 0.05 }, count: 20, near: 0.8, far: 14, size: [0.6, 1.2], front: true },
  { name: 'Flower_4_Group', style: { width: 0.9, sway: 0.05 }, count: 20, near: 0.8, far: 14, size: [0.6, 1.2], front: true },
  { name: 'Grass_Common_Tall', style: { width: 0.9, sway: 0.1, tint: [1.05, 1.25, 0.75] }, count: 160, near: 0.7, far: 24, size: [0.6, 1.2], front: true },
  { name: 'Grass_Wispy_Tall', style: { width: 0.9, sway: 0.1, tint: [1.05, 1.25, 0.75] }, count: 60, near: 0.7, far: 20, size: [0.6, 1.2], front: true },
];

/** A spot round the board: `out` cells from its edge, at `turn` (0 to 1) of the way round. */
function around(turn: number, out: number): [number, number] {
  const r = HALF + out, side = Math.floor(turn * 4), along = ((turn * 4) % 1) * 2 * r - r;
  return side === 0 ? [along, -r] : side === 1 ? [r, along] : side === 2 ? [-along, r] : [-r, -along];
}

function grow(g: Growth, seed: number, root: THREE.Object3D) {
  const props = new Props(g.name, g.style, g.count, root), dummy = new THREE.Object3D();
  for (let i = 0; i < g.count; i++) {
    const n = seed * 1000 + i, [x, z] = around(hash(n), g.near + (g.far - g.near) * hash(n + 0.31) ** 1.6);
    if (!g.front && z > HALF - 4) continue;
    dummy.position.set(x, groundHeight(x, z) - 0.06, z);
    dummy.rotation.y = hash(n + 0.57) * 6.28;
    dummy.scale.setScalar(g.size[0] + (g.size[1] - g.size[0]) * hash(n + 0.83));
    dummy.updateMatrix();
    props.add(dummy.matrix);
  }
  return props;
}

/** The meadow and forest round the board. */
export function buildScenery() {
  const root = new THREE.Group();
  const plants = GROWTH.map((g, i) => grow(g, i + 1, root)), view = new THREE.Frustum(), matrix = new THREE.Matrix4();
  return {
    root, update: (time: number) => blowWind(time),
    /** To be called when the camera is in place. Shadows need the plants outside the view too. */
    show(camera: THREE.Camera, withShadows: boolean) {
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const p of plants) p.show(withShadows ? null : view);
    },
  };
}
