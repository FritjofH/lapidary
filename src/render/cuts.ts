import * as THREE from 'three';
import type { GemType } from '../data/towers';

/** Profile points are [radius, height]; few segments give flat facets. */
function cut(profile: [number, number][], segments: number, scaleX = 1): THREE.BufferGeometry {
  const lathe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments, Math.PI / segments);
  lathe.scale(scaleX, 1, 1);
  const flat = lathe.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** Each gem type has its own cut, so it can be told apart without its colour. */
const CUTS: Record<GemType, () => THREE.BufferGeometry> = {
  B: () => cut([[0, -0.5], [0.42, 0.08], [0.42, 0.16], [0.24, 0.36], [0, 0.36]], 12, 0.78),
  D: () => cut([[0, -0.5], [0.5, 0.12], [0.5, 0.17], [0.3, 0.36], [0, 0.36]], 8),
  E: () => new THREE.SphereGeometry(0.42, 24, 16).scale(1, 0.82, 1),
  G: () => cut([[0, -0.42], [0.26, -0.42], [0.42, -0.2], [0.42, 0.22], [0.3, 0.42], [0, 0.42]], 4, 0.8),
  P: () => cut([[0, -0.45], [0.27, -0.3], [0.31, 0.2], [0, 0.66]], 6),
  Q: () => cut([[0, -0.36], [0.4, -0.16], [0.36, 0.06], [0.12, 0.46], [0, 0.62]], 9),
  R: () => cut([[0, -0.5], [0.52, 0.04], [0.42, 0.24], [0.24, 0.34], [0, 0.34]], 5),
  Y: () => cut([[0, -0.62], [0.36, 0], [0, 0.62]], 4),
};

const geometries = new Map<GemType, THREE.BufferGeometry>();
export function gemGeometry(type: GemType) {
  let g = geometries.get(type);
  if (!g) geometries.set(type, (g = CUTS[type]()));
  return g;
}
