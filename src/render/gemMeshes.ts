import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RECIPES, type GemType, type TowerDef } from '../data/towers';
import { gemGeometry } from './cuts';
import { FIGURES } from './figures';
import { gemMaterial } from './gemMaterial';
import { Kit } from './kit';

const stoneMaterial = new THREE.MeshLambertMaterial({ color: '#8d8472', flatShading: true });
export const brass = new THREE.MeshStandardMaterial({ color: '#e0a94a', roughness: 0.35, metalness: 0.85, emissive: '#5a3a10', emissiveIntensity: 0.5 });

/** Steps of [radius, bottom, height], eight-sided like cut stone. */
const step = (r: number, y: number, tall: number) => new THREE.CylinderGeometry(r * 0.94, r, tall, 8).rotateY(Math.PI / 8).translate(0, y + tall / 2, 0);
let plinthGeometry: THREE.BufferGeometry | null = null;
const plinth = () => (plinthGeometry ??= mergeGeometries([step(0.47, 0, 0.1), step(0.36, 0.1, 0.16), step(0.43, 0.26, 0.07)]));

/** How many special towers deep a tower's shortest recipe goes: 1 when it needs only plain gems. */
export function tierOf(kind: string): number {
  const recipes = RECIPES.filter((r) => r.out === kind);
  if (recipes.length === 0) return 0;
  return 1 + Math.max(...recipes[0].in.map(tierOf));
}

const PLINTH_TOP = 0.3;
/** The higher the tier, the richer the plinth: plain stone, a gold rim, gold studs, and last a gold step. */
function grandPlinth(kit: Kit, tier: number, main: GemType) {
  kit.solid(step(0.54, 0, 0.1), '#8d8472').solid(step(0.46, 0.1, 0.12), '#a39a86').solid(step(0.52, 0.22, 0.08), '#8d8472');
  if (tier >= 2) kit.metal(new THREE.TorusGeometry(0.5, 0.03, 5, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), '#f2b84a', { at: [0, PLINTH_TOP, 0] });
  if (tier >= 3) kit.ring(8, (a) => kit.gem(main, { at: [Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5], size: 0.13 }));
  if (tier >= 4) kit.metal(step(0.6, 0, 0.06), '#f2b84a');
}

function shadowed(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface TowerModel { root: THREE.Group; gem: THREE.Object3D; height: number }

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

interface Built { still: THREE.Group; spin: THREE.Group; height: number }
const built = new Map<string, Built>();

/** The shapes of a special tower are made once; every copy on the board shares them. */
function figure(def: TowerDef): Built {
  let b = built.get(def.id);
  if (!b) {
    const base = new Kit(), still = new Kit(), spin = new Kit(), height = PLINTH_TOP + FIGURES[def.id](still, spin);
    grandPlinth(base, tierOf(def.id), def.colors[0]);
    const all = base.build(), top = still.build();
    top.position.y = PLINTH_TOP;
    all.add(top);
    built.set(def.id, (b = { still: all, spin: spin.build(), height }));
  }
  return { still: b.still.clone(), spin: b.spin.clone(), height: b.height };
}

function plainGem({ type, quality }: NonNullable<TowerDef['gem']>): Built {
  const still = new THREE.Group(), size = 0.78 + quality * 0.08, base = shadowed(new THREE.Mesh(plinth(), stoneMaterial)), width = 0.7 + quality * 0.06;
  base.scale.set(width, 1, width);
  still.add(base);
  if (quality >= 3) still.add(...crystals(type, quality));
  return { still, spin: new THREE.Group().add(shadowed(gemMesh(type, size))), height: 0.42 + size * 0.55 };
}

/** Plain gems stand on a plinth and grow with their quality. Each special tower has a figure of its own. */
export function buildTower(def: TowerDef): TowerModel {
  const { still, spin, height } = def.gem ? plainGem(def.gem) : figure(def), root = new THREE.Group().add(still, spin);
  spin.position.y = height;
  return { root, gem: spin, height };
}
