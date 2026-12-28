import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

export interface Part { geometry: THREE.BufferGeometry; material: THREE.MeshLambertMaterial }
export type GroundMap = 'grass' | 'dirt' | 'grass-normal' | 'dirt-normal';

/** Packed files store numbers as small integers, which cannot be moved or scaled in place. */
function toFloats(from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const values = Float32Array.from({ length: from.count * from.itemSize }, (_, i) => from.getComponent(Math.floor(i / from.itemSize), i % from.itemSize));
  return new THREE.BufferAttribute(values, from.itemSize);
}

function unpack(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) if (geometry.hasAttribute(name)) g.setAttribute(name, toFloats(geometry.getAttribute(name)));
  return g.setIndex(geometry.index);
}

/** The same look without shine, at a fraction of the cost per pixel. Leaves are cut out of their texture. */
function matte({ name, map, color, transparent, alphaTest }: THREE.MeshStandardMaterial) {
  const cutOut = map !== null && (transparent || alphaTest > 0);
  return new THREE.MeshLambertMaterial({ name, map, color, alphaTest: cutOut ? 0.4 : 0, side: cutOut || name === 'Grass' ? THREE.DoubleSide : THREE.FrontSide });
}

function staticParts(root: THREE.Object3D): Part[] {
  const parts: Part[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    parts.push({ geometry: unpack(o.geometry).applyMatrix4(o.matrixWorld), material: matte(o.material as THREE.MeshStandardMaterial) });
  });
  return parts;
}

/** Loaded art. Everything here may be missing: each user has a simple shape to fall back on. */
export class Art {
  private readonly models = new Map<string, THREE.Object3D>();
  private readonly clips: THREE.AnimationClip[] = [];
  private readonly maps = new Map<GroundMap, THREE.Texture>();

  async load(onProgress: (share: number) => void) {
    const loader = new GLTFLoader(), images = new THREE.TextureLoader(), base = `${import.meta.env.BASE_URL}art/`;
    const maps: GroundMap[] = ['grass', 'dirt', 'grass-normal', 'dirt-normal'];
    let done = 0;
    const jobs = [
      ...['nature', 'units'].map(async (file) => this.addModels(await loader.loadAsync(`${base}${file}.glb`))),
      ...maps.map(async (name) => {
        const map = await images.loadAsync(`${base}${name}.webp`);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 8;
        this.maps.set(name, map);
      }),
    ].map((job, _, list) => job.catch((e: unknown) => console.warn('Art is missing, using simple shapes instead.', e)).then(() => onProgress(++done / list.length)));
    await Promise.all(jobs);
  }

  addModels({ scene, animations }: Pick<GLTF, 'scene' | 'animations'>) {
    for (const child of scene.children) this.models.set(child.name, child);
    this.clips.push(...animations);
  }
  /** The clip of a model whose name ends like this. Several models may share a clip name, so the tracks decide. */
  clip(model: string, name: string) {
    const bones = new Set<string>();
    this.models.get(model)?.traverse((o) => bones.add(o.name));
    return this.clips.find((c) => c.name.endsWith(name) && c.tracks.some((t) => bones.has(t.name.split('.')[0]))) ?? null;
  }
  model(name: string) { return this.models.get(name) ?? null; }
  map(name: GroundMap) { return this.maps.get(name) ?? null; }

  /** A still model standing on the ground, centred, `width` cells wide. Null when it did not load. */
  fitted(name: string, width: number): Part[] | null {
    const model = this.models.get(name);
    if (!model) return null;
    const parts = staticParts(model), box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3()), scale = width / Math.max(size.x, size.z);
    for (const p of parts) p.geometry.translate(-center.x, -box.min.y, -center.z).scale(scale, scale, scale);
    return parts;
  }
}

export const art = new Art();
