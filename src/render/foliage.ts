import * as THREE from 'three';
import { SIZE, type Point } from '../data/balance';
import { cellIndex } from '../sim/grid';
import { art, type Part } from './assets';
import { hash } from './noise';
import { Pool } from './pool';

const time = { value: 0 };
export const blowWind = (seconds: number) => { time.value = seconds; };

/** Bends the top of a plant in the wind. The root stays where it is. */
function swaying(material: THREE.MeshStandardMaterial, amount: number) {
  const m = material.clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float gust = uTime * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.22;
      transformed.xz += vec2(sin(gust) + 0.4 * sin(gust * 2.7), cos(gust * 0.8)) * position.y * ${amount.toFixed(3)};
      #endif`);
  };
  m.customProgramCacheKey = () => `sway${amount}`;
  return m;
}

export interface PropStyle {
  width: number; sway?: number; shadows?: boolean;
  /** Multiplies the colours, strongest part first; above 1 brightens. */
  tint?: readonly [number, number, number];
}

/** Lights leaves as one soft mass instead of thousands of separate flakes. */
function softenNormals(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingSphere();
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), { center } = geometry.boundingSphere!, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(center).normalize().multiplyScalar(0.8);
    v.y += 0.7;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

/** Many copies of one model. Shows nothing when the model did not load. */
export class Props {
  private readonly pools: Pool[];
  constructor(name: string, { width, sway = 0, tint, shadows = false }: PropStyle, max: number, scene: THREE.Object3D) {
    const styled = ({ geometry, material }: Part) => {
      const m = sway > 0 ? swaying(material, sway) : material.clone();
      const leafy = sway > 0 && !material.name.startsWith('Bark');
      if (leafy) softenNormals(geometry);
      if (leafy && tint) m.color.setRGB(...tint);
      const pool = new Pool(geometry, m, max, scene, shadows);
      pool.mesh.receiveShadow = true;
      return pool;
    };
    this.pools = (art.fitted(name, width) ?? []).map(styled);
  }
  begin() { for (const p of this.pools) p.begin(); }
  add(at: THREE.Matrix4) { for (const p of this.pools) p.add(at); }
  end() { for (const p of this.pools) p.end(); }
}

/** Grass and flowers on the free cells of the board. They give way to walls, gems and feet. */
export class Turf {
  readonly root = new THREE.Group();
  private readonly kinds: Props[];
  private readonly dummy = new THREE.Object3D();

  constructor() {
    const grass = { width: 0.5, sway: 0.12, tint: [0.8, 1.0, 0.6] as const }, max = SIZE * SIZE;
    this.kinds = [
      new Props('Grass_Common_Short', grass, max, this.root), new Props('Grass_Wispy_Short', grass, max, this.root), new Props('Clover_1', { width: 0.5, sway: 0.04 }, max, this.root),
      new Props('Flower_3_Group', { width: 0.55, sway: 0.07 }, max, this.root), new Props('Flower_4_Group', { width: 0.55, sway: 0.07 }, max, this.root),
    ];
  }

  sync(cells: readonly number[], route: readonly Point[]) {
    const busy = new Set(route.map((p) => cellIndex(p.x, p.y)));
    for (const k of this.kinds) k.begin();
    for (let i = 0; i < cells.length; i++) if (cells[i] === 0 && !busy.has(i)) this.plant(i);
    for (const k of this.kinds) k.end();
  }

  private plant(i: number) {
    for (let n = 0; n < 2; n++) {
      const luck = hash(i * 5.3 + n * 91), kind = luck < 0.3 ? 0 : luck < 0.55 ? 1 : luck < 0.6 ? 2 : luck < 0.615 ? 3 : luck < 0.63 ? 4 : -1;
      if (kind < 0) continue;
      const x = (i % SIZE) - (SIZE - 1) / 2, z = Math.floor(i / SIZE) - (SIZE - 1) / 2;
      this.dummy.position.set(x + hash(i + n * 7.7) - 0.5, 0, z + hash(i * 1.9 + n * 3.1) - 0.5);
      this.dummy.rotation.y = luck * 200;
      this.dummy.scale.setScalar(0.55 + hash(i * 2.7 + n) * 0.5);
      this.dummy.updateMatrix();
      this.kinds[kind].add(this.dummy.matrix);
    }
  }
}
