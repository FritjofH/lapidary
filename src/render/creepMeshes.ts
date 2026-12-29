import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Figure } from './creatures';

type Vec = [number, number, number];

function part(geometry: THREE.BufferGeometry, color: string, at: Vec, scale: Vec = [1, 1, 1], turn: Vec = [0, 0, 0]) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.scale(...scale).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at);
  g.computeVertexNormals();
  const c = new THREE.Color(color), n = g.getAttribute('position').count, colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail);
const spike = () => new THREE.ConeGeometry(1, 1, 5);
const rod = () => new THREE.CylinderGeometry(1, 0.6, 1, 5);

function legs(color: string, reach: number, height: number, thick = 0.035) {
  return [-0.22, 0, 0.22].flatMap((x) => [-1, 1].map((side) =>
    part(rod(), color, [x, height / 2, side * reach], [thick, height * 1.5, thick], [side * -0.75, 0, 0])));
}
const eyes = (x: number, y: number, z: number, size: number, color: string) =>
  [-1, 1].map((side) => part(ball(0), color, [x, y, side * z], [size, size, size]));

/** The last boss in one of its coats, larger than the others and full of crystals. */
const vaultbreaker = (body: string, crystal: string) => () => [
  part(ball(), body, [-0.3, 1.3, 0], [1.7, 1, 1.1]), part(ball(), body, [1.6, 1.2, 0], [0.7, 0.6, 0.7]),
  ...[-1.4, -0.7, 0, 0.7].flatMap((x) => [-0.4, 0.4].map((z) => part(spike(), crystal, [x, 2.4, z], [0.25, 1.4, 0.25], [z, 0, 0]))),
  ...legs('#141014', 0.8, 0.9, 0.2).map((g) => g.scale(2.4, 1, 1)), ...eyes(2.1, 1.4, 0.35, 0.13, '#ffd0ff'),
];

const tyrant = () => [
  part(ball(), '#4a3040', [-0.1, 0.75, 0], [0.95, 0.6, 0.72]), part(ball(), '#2c1d28', [0.85, 0.6, 0], [0.36, 0.32, 0.38]),
  ...[-0.6, -0.2, 0.2].flatMap((x, i) => [-0.25, 0.25].map((z) => part(spike(), '#d86bff', [x, 1.35 - Math.abs(i - 1) * 0.1, z], [0.13, 0.6, 0.13], [z, 0, 0]))),
  ...[-1, 1].map((side) => part(spike(), '#d9c7a0', [1.25, 0.55, side * 0.2], [0.09, 0.5, 0.09], [0, 0, -Math.PI / 2])),
  ...legs('#1d141b', 0.72, 0.5, 0.11).map((g) => g.scale(1.9, 1, 1)), ...eyes(1.12, 0.74, 0.18, 0.08, '#ffb03a'),
];

const rat = () => [
  part(ball(), '#a34a3a', [-0.05, 0.17, 0], [0.2, 0.14, 0.16]), part(ball(0), '#5c2620', [0.16, 0.15, 0], [0.09, 0.08, 0.09]),
  ...legs('#3b1b17', 0.16, 0.14, 0.022),
];

/** Simple figures for when the art did not load. All creeps face +x and are about one cell long. */
const BODIES: Record<Figure, () => THREE.BufferGeometry[]> = {
  normal: () => [
    part(ball(), '#6d4a35', [-0.08, 0.27, 0], [0.34, 0.2, 0.25]), part(ball(), '#3c2b25', [0.27, 0.23, 0], [0.14, 0.12, 0.15]),
    ...legs('#2a201c', 0.26, 0.22), ...eyes(0.36, 0.27, 0.07, 0.035, '#ffd27a'),
  ],
  swarm: rat,
  packrat: () => rat().map((g) => g.scale(6, 6, 6)),
  fast: () => [
    part(ball(), '#c2a14a', [-0.12, 0.3, 0], [0.34, 0.1, 0.11]), part(spike(), '#8d6f2b', [0.32, 0.3, 0], [0.09, 0.32, 0.09], [0, 0, -Math.PI / 2]),
    ...legs('#4f3f1c', 0.3, 0.3, 0.025), ...eyes(0.24, 0.35, 0.07, 0.035, '#ff6a4a'),
  ],
  armored: () => [
    part(ball(), '#59636e', [-0.04, 0.3, 0], [0.42, 0.29, 0.34]), part(ball(0), '#8d99a6', [-0.04, 0.42, 0], [0.3, 0.22, 0.24]),
    part(ball(), '#2d3238', [0.36, 0.2, 0], [0.13, 0.12, 0.14]), ...legs('#24282d', 0.3, 0.18, 0.05),
  ],
  warded: () => [
    part(ball(), '#3d4a63', [-0.08, 0.28, 0], [0.34, 0.21, 0.25]), part(ball(), '#262e40', [0.27, 0.23, 0], [0.14, 0.12, 0.15]),
    ...[-0.24, -0.06, 0.12].map((x) => part(ball(0), '#7df0ff', [x, 0.48, 0], [0.05, 0.09, 0.05])), ...legs('#1b2130', 0.26, 0.22),
  ],
  flying: () => [
    part(ball(), '#d9cdb4', [-0.05, 0, 0], [0.3, 0.12, 0.12]), part(ball(), '#a8977a', [0.24, 0.02, 0], [0.1, 0.1, 0.1]),
    ...eyes(0.3, 0.05, 0.07, 0.04, '#7a2c2c'), ...[-1, 1].map((side) => part(ball(0), '#efe3c4', [0, 0.1, side * 0.35], [0.2, 0.02, 0.3])),
  ],
  boss: tyrant,
  test: tyrant,
  final: vaultbreaker('#5f7f9e', '#b05cff'),
  'final-scales': vaultbreaker('#e0a83a', '#b05cff'),
  'final-hide': vaultbreaker('#7e2a22', '#ff6a1a'),
};

export const creepGeometry = (kind: Figure) => mergeGeometries(BODIES[kind]());
