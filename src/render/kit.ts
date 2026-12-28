import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GemType } from '../data/towers';
import { art } from './assets';
import { painted, snapshot } from './creatures';
import { gemGeometry } from './cuts';
import { gemMaterial } from './gemMaterial';

type Vec = [number, number, number];
export interface Place { at?: Vec; turn?: Vec; size?: number | Vec }

const matte = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, metalness: 0.45, emissive: '#2a2118', emissiveIntensity: 0.6 });
const glowing = new THREE.MeshBasicMaterial({ vertexColors: true });

const SHINY = new Set(['Gold', 'Steel', 'Metal', 'Armor']);

/** Collects the parts of a figure and joins those of one material, so that a detailed figure is only a few draw calls. */
export class Kit {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  private add(material: THREE.Material, shape: THREE.BufferGeometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Place, color?: string) {
    const g = shape.index ? shape.toNonIndexed() : shape.clone(), scale: Vec = typeof size === 'number' ? [size, size, size] : size;
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale)));
    g.computeVertexNormals();
    if (color) {
      const c = new THREE.Color(color), n = g.getAttribute('position').count, colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    this.parts.set(material, [...(this.parts.get(material) ?? []), g]);
    return this;
  }

  solid(shape: THREE.BufferGeometry, color: string, place: Place = {}) { return this.add(matte, shape, place, color); }
  metal(shape: THREE.BufferGeometry, color: string, place: Place = {}) { return this.add(shiny, shape, place, color); }
  glow(shape: THREE.BufferGeometry, color: string, place: Place = {}) { return this.add(glowing, shape, place, color); }
  gem(type: GemType, place: Place = {}, tint?: string) { return this.crystal(gemGeometry(type), type, place, tint); }
  /** Any shape, made of the same crystal as a gem type. */
  crystal(shape: THREE.BufferGeometry, type: GemType, place: Place = {}, tint?: string) { return this.add(gemMaterial(type, tint), shape, place); }

  /** Repeats a part in a ring. */
  ring(count: number, make: (angle: number, i: number) => void) {
    for (let i = 0; i < count; i++) make((i / count) * Math.PI * 2, i);
    return this;
  }

  /** A loaded model, repainted by material name. Draws a plain block when it did not load. */
  model(name: string, width: number, paint: Record<string, string>, place: Place = {}) {
    const parts = art.fitted(name, width);
    if (!parts) return this.solid(new THREE.BoxGeometry(width, width, width).translate(0, width / 2, 0), Object.values(paint)[0], place);
    for (const { geometry, material } of parts) this.add(SHINY.has(material.name) ? shiny : matte, geometry, place, paint[material.name] ?? `#${material.color.getHexString()}`);
    return this;
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, shapes] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(shapes), material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

/** A character frozen in one pose, `height` tall, looking along +x, and where its right hand and its head are. Null when it did not load. */
export function statue(name: string, clipName: string, height: number, paint: Record<string, string>) {
  const root = art.model(name), clip = art.clip(name, clipName);
  if (!root || !clip) return null;
  const mixer = new THREE.AnimationMixer(root), meshes: THREE.Mesh[] = [], hand = new THREE.Vector3(), head = new THREE.Vector3();
  mixer.clipAction(clip).play();
  mixer.setTime(0);
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); if (o.name.startsWith('PalmR')) o.getWorldPosition(hand); if (/^Head(_\d+)?$/.test(o.name)) o.getWorldPosition(head); });
  const ahead = (v: THREE.Vector3) => v.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const parts = meshes.map((mesh) => {
    const geometry = painted(mesh, {}).setAttribute('position', new THREE.BufferAttribute(snapshot([mesh], ahead), 3));
    geometry.computeBoundingBox();
    return { geometry, color: paint[(mesh.material as THREE.Material).name] };
  });
  mixer.stopAllAction();
  const box = parts.reduce((all, p) => all.union(p.geometry.boundingBox!), new THREE.Box3()), scale = height / (box.max.y - box.min.y);
  const shift = new THREE.Vector3(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  for (const { geometry } of parts) geometry.translate(shift.x, shift.y, shift.z).scale(scale, scale, scale);
  const place = (v: THREE.Vector3) => ahead(v).add(shift).multiplyScalar(scale);
  return { parts, hand: place(hand), head: place(head) };
}
