import * as THREE from 'three';
import type { GemType, TowerDef } from '../data/towers';
import { GEM_COLORS } from './palette';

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
  E: () => new THREE.SphereGeometry(0.42, 24, 16).scale(1, 0.82, 1) as THREE.BufferGeometry,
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

const materials = new Map<GemType, THREE.MeshPhysicalMaterial>();
function gemMaterial(type: GemType) {
  let m = materials.get(type);
  if (m) return m;
  // Deeper than the icon colour: light and reflections add the brightness back.
  const color = new THREE.Color(GEM_COLORS[type]).multiplyScalar(type === 'D' ? 0.55 : 0.7);
  m = new THREE.MeshPhysicalMaterial({
    color, emissive: color, emissiveIntensity: type === 'D' ? 0.12 : 0.45, roughness: 0.12, metalness: 0.05,
    clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 1.1, iridescence: type === 'E' ? 1 : 0, iridescenceIOR: 1.9,
  });
  materials.set(type, m);
  return m;
}

const plinthGeometry = new THREE.CylinderGeometry(0.34, 0.45, 0.26, 8).translate(0, 0.13, 0);
const plinthMaterial = new THREE.MeshStandardMaterial({ color: '#77736a', roughness: 0.9, flatShading: true });
const collarGeometry = new THREE.TorusGeometry(0.34, 0.045, 6, 24).rotateX(Math.PI / 2).translate(0, 0.28, 0);
export const brass = new THREE.MeshStandardMaterial({ color: '#c89a4a', roughness: 0.32, metalness: 0.95 });

function shadowed(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface TowerModel { root: THREE.Group; gem: THREE.Object3D; shards: THREE.Object3D; height: number }

/** A gem on a plinth. Special towers get a brass collar and small orbiting shards of their other colours. */
export function buildTower(def: TowerDef): TowerModel {
  const root = new THREE.Group(), gem = new THREE.Group(), shards = new THREE.Group();
  root.add(shadowed(new THREE.Mesh(plinthGeometry, plinthMaterial)));
  const [main, ...others] = def.colors;
  const strength = Math.log10(10 + def.damage / def.rate);
  const size = def.gem ? 0.62 + def.gem.quality * 0.1 : Math.min(1.55, 1 + (strength - 1) * 0.2);
  const stone = shadowed(new THREE.Mesh(gemGeometry(main), gemMaterial(main)));
  stone.scale.setScalar(size);
  gem.add(stone);
  if (!def.gem) {
    root.add(shadowed(new THREE.Mesh(collarGeometry, brass)));
    const ring = others.length > 0 ? others : [main];
    const count = Math.max(3, ring.length * 2);
    for (let i = 0; i < count; i++) {
      const type = ring[i % ring.length], shard = new THREE.Mesh(gemGeometry(type), gemMaterial(type));
      const angle = (i / count) * Math.PI * 2;
      shard.position.set(Math.cos(angle) * 0.46, 0, Math.sin(angle) * 0.46);
      shard.scale.setScalar(0.17);
      shards.add(shard);
    }
  }
  const height = 0.38 + size * 0.55;
  gem.position.y = shards.position.y = height;
  root.add(gem, shards);
  return { root, gem, shards, height };
}
