import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CreepKind } from '../data/waves';
import { art } from './assets';
import { creepGeometry } from './creepMeshes';
import { hash } from './noise';
import { Pool } from './pool';
import { dress, paintOf, type VaultbreakerCoat } from './vaultbreaker';

/** What a creature looks like. The last boss has a look for each coat it wears. */
export type Figure = CreepKind | 'final-scales' | 'final-hide';
export const FINAL_FIGURES: Record<VaultbreakerCoat, Figure> = { shell: 'final', scales: 'final-scales', hide: 'final-hide' };

interface Look {
  model: string;
  /** Clip names end with these. */
  walk: string; death?: string;
  /** Length in cells, and walk cycles per cell so that feet do not slide. */
  length: number; stride: number;
  /** Quarter turns from the model's own direction to the one it walks in, +x. Most are built facing +z. */
  turns?: number;
  /** What the last boss wears. */
  coat?: VaultbreakerCoat;
  /** Weathered like an old statue. */
  mossy?: boolean;
  /** New colours by material name: the originals are too dark to read from above. */
  paint: Record<string, string>;
}

const vaultbreaker = (coat: VaultbreakerCoat): Look => ({ model: 'Trex', walk: 'TRex_Run', death: 'TRex_Death', length: 5.8, stride: 0.2, coat, paint: paintOf(coat) });

const LOOKS: Record<Figure, Look> = {
  final: vaultbreaker('shell'), 'final-scales': vaultbreaker('scales'), 'final-hide': vaultbreaker('hide'),
  normal: { model: 'Spider', walk: 'Spider_Walk', death: 'Spider_Death', length: 1.15, stride: 0.9, paint: { Material: '#5a4436', 'Material.001': '#e0702e' } },
  swarm: { model: 'Rat', walk: 'Rat_Run', death: 'Rat_Death', length: 1.1, stride: 1, paint: { Grey: '#a08468', Pink: '#f0a58e' } },
  fast: { model: 'Snake_angry', walk: 'Snake_Walk', length: 1.05, stride: 0.6, paint: { DarkGreen: '#c98a1c', LightGreen: '#f4d873', Purple: '#5a2440' } },
  armored: { model: 'Crab', turns: 0, walk: 'Walk', death: 'Death', length: 1.1, stride: 0.9, paint: { Main: '#5f7f9e', Main_Dark: '#3b4f66', White: '#f4efe0' } },
  warded: { model: 'Frog', walk: 'Frog_Jump', death: 'Frog_Death', length: 1, stride: 0.7, paint: { Green: '#6a6ff0', Yellow: '#7df0ff', Red: '#c04ad0' } },
  flying: { model: 'Wasp', turns: 0, walk: 'Wasp_Flying', death: 'Wasp_Death', length: 1, stride: 1.6, paint: { Black: '#3a2c26', Orange: '#e06a1c', Yellow: '#ffc832', LightBlue: '#d8f4ff' } },
  boss: { model: 'Trex', walk: 'TRex_Walk', death: 'TRex_Death', length: 3.4, stride: 0.42, paint: { Green: '#7a3448', LightGreen: '#a8505a', LightYellow: '#e8b878', Black: '#1a1014', Red: '#ff5a3c' } },
  packrat: { model: 'Rat', walk: 'Rat_Run', death: 'Rat_Death', length: 3.4, stride: 0.34, paint: { Grey: '#7a4a2c', Pink: '#e88a6a' } },
  test: { model: 'Trex', walk: 'TRex_Walk', death: 'TRex_Death', length: 4.3, stride: 0.33, mossy: true, paint: { Green: '#7d8078', LightGreen: '#9a9c90', LightYellow: '#c9c8b8', Black: '#4c4f49', Red: '#5dffb0' } },
};

const WALK_FRAMES = 16, DEATH_FRAMES = 12, WIDTH = 1024;

export interface Creature { geometry: THREE.BufferGeometry; material: THREE.Material; walkFrames: number; deathFrames: number; stride: number; bounds: THREE.Sphere }

/** Every pose of an animation, stored as pixels. The graphics card then animates a whole wave in one draw call. */
function poseTexture(poses: Float32Array[]) {
  const texels = poses[0].length / 3, height = Math.ceil((poses.length * texels) / WIDTH), data = new Float32Array(WIDTH * height * 4);
  poses.forEach((pose, row) => {
    for (let i = 0; i < texels; i++) data.set(pose.subarray(i * 3, i * 3 + 3), (row * texels + i) * 4);
  });
  const texture = new THREE.DataTexture(data, WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

/** Gold in the light and shade of the creature's own colours, which still show through a little. */
const GILT = `mix(mix(vec3(0.16, 0.05, 0.0), vec3(0.95, 0.5, 0.03), pow(dot(color.rgb, vec3(0.3, 0.6, 0.1)), 0.45)), color.rgb, 0.1)
#ifdef USE_INSTANCING_COLOR
  * instanceColor.rgb
#endif
`;

function posedMaterial(poses: Float32Array[]) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), uPoses = { value: poseTexture(poses) }, count = poses[0].length / 3;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPoses = uPoses;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aPose;
      uniform highp sampler2D uPoses;
      vec3 poseAt(float row) { int i = int(row) * ${count} + gl_VertexID; return texelFetch(uPoses, ivec2(i % ${WIDTH}, i / ${WIDTH}), 0).xyz; }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(poseAt(aPose.x), poseAt(aPose.y), aPose.z);')
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (aPose.w > 0.5) { vec3 gilt = ${GILT}; vColor.rgb = gilt; }`);
  };
  material.customProgramCacheKey = () => `posed${count}`;
  return material;
}

export function painted(mesh: THREE.Mesh, paint: Look['paint']) {
  const from = mesh.geometry, g = new THREE.BufferGeometry(), material = mesh.material as THREE.MeshStandardMaterial, count = from.getAttribute('position').count;
  const color = new THREE.Color(paint[material.name] ?? material.color), colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)).setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g.setIndex(from.index ?? [...Array(count).keys()]);
}

const MOSS = new THREE.Color('#5f7a35');
/** Uneven grey, with moss where rain would settle. */
function weather({ mossy }: Look, geometry: THREE.BufferGeometry, pose: Float32Array) {
  if (!mossy) return;
  const colors = geometry.getAttribute('color'), c = new THREE.Color(), top = new THREE.Box3().setFromArray(pose).max.y;
  for (let i = 0; i < colors.count; i++) {
    const [x, y, z] = pose.subarray(i * 3, i * 3 + 3), patch = Math.sin(x * 5 + z * 3) * Math.cos(z * 6 - x * 2) + (y / top) * 0.7;
    c.fromBufferAttribute(colors, i).multiplyScalar(0.72 + 0.4 * hash(i)).lerp(MOSS, patch > 0.75 ? 0.75 : 0);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
/** Turns a point of a creature's model so that +x is the way it walks. */
export const faceAhead = (kind: Figure, v: THREE.Vector3) => v.applyAxisAngle(UP, (LOOKS[kind].turns ?? 1) * (Math.PI / 2));

/** Where every vertex is right now, moved by `place`. */
export function snapshot(meshes: THREE.Mesh[], place: (v: THREE.Vector3) => THREE.Vector3) {
  const count = meshes.reduce((sum, m) => sum + m.geometry.getAttribute('position').count, 0);
  const out = new Float32Array(count * 3), v = new THREE.Vector3();
  let at = 0;
  for (const mesh of meshes)
    for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++, at += 3)
      place(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)).toArray(out, at);
  return out;
}

const bounds = (pose: Float32Array) => new THREE.Box3().setFromArray(pose).getBoundingSphere(new THREE.Sphere());

/** Puts the first pose on the ground, centred, `length` cells long, and moves the others along with it. */
function fit(poses: Float32Array[], length: number) {
  const box = new THREE.Box3().setFromArray(poses[0]), c = box.getCenter(new THREE.Vector3()), scale = length / (box.max.x - box.min.x);
  for (const pose of poses)
    for (let i = 0; i < pose.length; i += 3) {
      pose[i] = (pose[i] - c.x) * scale;
      pose[i + 1] = (pose[i + 1] - box.min.y) * scale;
      pose[i + 2] = (pose[i + 2] - c.z) * scale;
    }
}

function animated(kind: Figure): Creature | null {
  const look = LOOKS[kind], root = art.model(look.model);
  if (!root) return null;
  const undress = look.coat && dress(root, look.coat);
  const creature = recorded(kind, look, root);
  undress?.();
  return creature;
}

/** Plays the clips of a model and keeps every pose. */
function recorded(kind: Figure, look: Look, root: THREE.Object3D): Creature | null {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
  const geometry = mergeGeometries(meshes.map((m) => painted(m, look.paint)));
  const mixer = new THREE.AnimationMixer(root), poses: Float32Array[] = [];
  const record = (name: string, frames: number, loops: boolean) => {
    const clip = art.clip(look.model, name);
    if (!clip) return 0;
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    for (let i = 0; i < frames; i++) {
      mixer.setTime((clip.duration * i * 0.999) / (loops ? frames : frames - 1));
      root.updateMatrixWorld(true);
      poses.push(snapshot(meshes, (v) => faceAhead(kind, v)));
    }
    return frames;
  };
  const walkFrames = record(look.walk, WALK_FRAMES, true);
  if (walkFrames === 0) return null;
  const deathFrames = look.death ? record(look.death, DEATH_FRAMES, false) : 0;
  mixer.stopAllAction();
  fit(poses, look.length);
  weather(look, geometry, poses[0]);
  return { geometry, material: posedMaterial(poses), walkFrames, deathFrames, stride: look.stride, bounds: bounds(poses[0]) };
}

/** A stiff little figure for when the art did not load. */
function plain(kind: Figure): Creature {
  const geometry = creepGeometry(kind), pose = geometry.getAttribute('position').array as Float32Array;
  return { geometry, material: posedMaterial([pose]), walkFrames: 1, deathFrames: 0, stride: 1, bounds: bounds(pose) };
}

const made = new Map<Figure, Creature>();
export function creature(kind: Figure): Creature {
  let c = made.get(kind);
  if (!c) made.set(kind, (c = animated(kind) ?? plain(kind)));
  return c;
}

/** All creeps of one kind on screen. */
export class Herd {
  readonly pool: Pool;
  readonly creature: Creature;
  private readonly poses: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(kind: Figure, private readonly max: number, scene: THREE.Object3D) {
    this.creature = creature(kind);
    const geometry = this.creature.geometry.clone();
    this.poses = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aPose', this.poses);
    this.pool = new Pool(geometry, this.creature.material, max, scene);
  }
  begin() { this.count = 0; this.pool.begin(); }
  end() { this.poses.needsUpdate = true; this.pool.end(); }

  /** `cycle` counts walk cycles; whole numbers are the same pose. */
  walk(at: THREE.Matrix4, cycle: number, color: THREE.Color, gilded = false) {
    const n = this.creature.walkFrames, f = (cycle - Math.floor(cycle)) * n, a = Math.floor(f) % n;
    this.put(at, color, [a, (a + 1) % n, f % 1, Number(gilded)]);
  }

  /** `share` runs from 0, still standing, to 1, down. */
  die(at: THREE.Matrix4, share: number, color: THREE.Color, gilded = false) {
    const { walkFrames, deathFrames } = this.creature;
    if (deathFrames === 0) { this.walk(at, 0, color, gilded); return; }
    const f = Math.min(share, 1) * (deathFrames - 1), a = Math.floor(f);
    this.put(at, color, [walkFrames + a, walkFrames + Math.min(a + 1, deathFrames - 1), f - a, Number(gilded)]);
  }

  private put(at: THREE.Matrix4, color: THREE.Color, blend: [from: number, to: number, mix: number, gilded: number]) {
    if (this.count >= this.max) return;
    this.poses.setXYZW(this.count++, ...blend);
    this.pool.add(at, color);
  }
}
