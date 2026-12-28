import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Effect, GemType, TowerDef } from '../data/towers';
import { gemMaterial } from './gemMaterial';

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

const stoneMaterial = new THREE.MeshLambertMaterial({ color: '#8d8472', flatShading: true });
const darkStone = new THREE.MeshLambertMaterial({ color: '#54423c', flatShading: true });
const lava = new THREE.MeshBasicMaterial({ color: '#ff8a2a' });
export const brass = new THREE.MeshStandardMaterial({ color: '#e0a94a', roughness: 0.35, metalness: 0.85, emissive: '#5a3a10', emissiveIntensity: 0.5 });

/** Steps of [radius, bottom, height], eight-sided like cut stone. */
const steps = (rows: [number, number, number][]) =>
  mergeGeometries(rows.map(([r, y, tall]) => new THREE.CylinderGeometry(r * 0.94, r, tall, 8).rotateY(Math.PI / 8).translate(0, y + tall / 2, 0)));
const around = (count: number, make: (angle: number) => THREE.BufferGeometry) =>
  mergeGeometries(Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2)));

const once = <T>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
const plinth = once(() => steps([[0.47, 0, 0.1], [0.36, 0.1, 0.16], [0.43, 0.26, 0.07]]));
const grandPlinth = once(() => steps([[0.52, 0, 0.1], [0.45, 0.1, 0.08], [0.34, 0.18, 0.2], [0.44, 0.38, 0.08]]));
const trim = once(() => new THREE.TorusGeometry(0.42, 0.035, 5, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8).translate(0, 0.42, 0));

/** What surrounds the gem of a special tower, by what the tower does. */
const FRAMES = {
  /** Curved prongs that hold the gem. */
  claws: once(() => around(4, (angle) => new THREE.TorusGeometry(0.36, 0.035, 5, 8, Math.PI * 0.6).rotateZ(-Math.PI * 0.3).translate(0.12, 0.82, 0).rotateY(angle))),
  /** A bowl of fire. */
  brazier: once(() => around(6, (angle) => new THREE.ConeGeometry(0.09, 0.42, 4).rotateZ(-0.35).translate(0.46, 0.58, 0).rotateY(angle))),
  /** Four pillars, for towers that help their neighbours. */
  shrine: once(() => mergeGeometries([
    around(4, (angle) => new THREE.CylinderGeometry(0.045, 0.06, 0.95, 6).translate(0.46, 0.88, 0).rotateY(angle + Math.PI / 4)),
    around(4, (angle) => new THREE.SphereGeometry(0.09, 4, 2).translate(0.46, 1.42, 0).rotateY(angle + Math.PI / 4)),
  ])),
  /** Tilted rings, for towers that curse what passes. */
  rings: once(() => mergeGeometries([0.45, -0.45].map((tilt) => new THREE.TorusGeometry(0.56, 0.028, 5, 28).rotateX(Math.PI / 2 + tilt).translate(0, 0.98, 0)))),
};
type Frame = keyof typeof FRAMES;

function frameOf({ effects }: TowerDef): Frame {
  const has = (k: Effect['k']) => effects.some((e) => e.k === k);
  if (has('burn')) return 'brazier';
  if (has('aura')) return 'shrine';
  return has('curse') ? 'rings' : 'claws';
}

function shadowed(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface TowerModel { root: THREE.Group; gem: THREE.Object3D; shards: THREE.Object3D; height: number }

const gemMesh = (type: GemType, size: number) => {
  const mesh = new THREE.Mesh(gemGeometry(type), gemMaterial(type));
  mesh.scale.setScalar(size);
  return mesh;
};

/** Small crystals growing round the foot of better gems. */
function crystals(type: GemType, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + 0.4, mesh = gemMesh(type === 'E' ? 'P' : type, 0.2);
    mesh.material = gemMaterial(type);
    mesh.position.set(Math.cos(angle) * 0.44, 0.14, Math.sin(angle) * 0.44);
    mesh.rotation.set(Math.sin(angle) * 0.5, 0, -Math.cos(angle) * 0.5);
    return mesh;
  });
}

function orbiting(types: readonly GemType[]) {
  const count = Math.max(3, types.length * 2);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2, shard = gemMesh(types[i % types.length], 0.17);
    shard.position.set(Math.cos(angle) * 0.46, 0, Math.sin(angle) * 0.46);
    return shard;
  });
}

function addFrame(root: THREE.Group, def: TowerDef) {
  const frame = frameOf(def), fiery = frame === 'brazier';
  root.add(shadowed(new THREE.Mesh(grandPlinth(), fiery ? darkStone : stoneMaterial)), new THREE.Mesh(trim(), fiery ? lava : brass));
  root.add(shadowed(new THREE.Mesh(FRAMES[frame](), fiery ? darkStone : frame === 'shrine' ? stoneMaterial : brass)));
}

/** A gem on a plinth. Better gems are larger with crystals at their foot; special towers get a frame that shows what they do. */
export function buildTower(def: TowerDef): TowerModel {
  const root = new THREE.Group(), gem = new THREE.Group(), shards = new THREE.Group(), [main, ...others] = def.colors;
  const strength = Math.log10(10 + def.damage / def.rate);
  const size = def.gem ? 0.78 + def.gem.quality * 0.08 : Math.min(1.45, 1 + (strength - 1) * 0.18);
  gem.add(shadowed(gemMesh(main, size)));
  if (def.gem) {
    const base = shadowed(new THREE.Mesh(plinth(), stoneMaterial)), width = 0.7 + def.gem.quality * 0.06;
    base.scale.set(width, 1, width);
    root.add(base);
    if (def.gem.quality >= 3) root.add(...crystals(main, def.gem.quality));
  } else {
    addFrame(root, def);
    shards.add(...orbiting(others.length > 0 ? others : [main]));
  }
  const height = (def.gem ? 0.42 : 0.55) + size * 0.55;
  gem.position.y = shards.position.y = height;
  root.add(gem, shards);
  return { root, gem, shards, height };
}
