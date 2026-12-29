import * as THREE from 'three';
import { SIZE } from '../data/balance';
import { STONE } from '../sim/state';
import { art, type Part } from './assets';
import { toWorld } from './board';
import { hash } from './noise';
import { Pool } from './pool';

const ROCKS = ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Rock_Medium_4'];

/** Stones of the maze are pale. Rocks that were there before are mossy, and higher. */
interface Look { color: THREE.ColorRepresentation; tall: number }
const PALE: Look = { color: '#ffffff', tall: 1 };

function plainRock(): Part[] {
  const geometry = new THREE.IcosahedronGeometry(0.52, 1).scale(1, 0.8, 1).translate(0, 0.28, 0);
  return [{ geometry, material: new THREE.MeshLambertMaterial({ color: '#9c9482', flatShading: true }) }];
}

function rocks(): Part[][] {
  const loaded = ROCKS.flatMap((name) => { const parts = art.fitted(name, 1.16); return parts ? [parts] : []; });
  return loaded.length > 0 ? loaded : [plainRock()];
}

export class StoneView {
  private readonly variants: Pool[][];
  private drawn: string | null = null;
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Object3D, private readonly value = STONE, private readonly look = PALE) {
    this.variants = rocks().map((parts) => parts.map(({ geometry, material }) => {
      const own = material.clone();
      if (own.map) own.color.set(look.color).multiplyScalar(1.7);
      const pool = new Pool(geometry, own, SIZE * SIZE, scene, true);
      pool.mesh.receiveShadow = true;
      return pool;
    }));
  }

  get count() { return this.variants.reduce((sum, [pool]) => sum + pool.mesh.count, 0); }
  clear() { this.drawn = null; }

  sync(cells: readonly number[]) {
    const stones = cells.flatMap((c, i) => (c === this.value ? [i] : [])), key = stones.join();
    if (key === this.drawn) return;
    this.drawn = key;
    const pools = this.variants.flat();
    for (const p of pools) p.begin();
    for (const i of stones) this.place(i);
    for (const p of pools) p.end();
  }

  private place(i: number) {
    const x = i % SIZE, y = Math.floor(i / SIZE), n = hash(i + 9), { dummy } = this;
    dummy.position.copy(toWorld(x, y, -0.05));
    dummy.rotation.y = n * 6.28;
    dummy.scale.set(1 + n * 0.12, (0.95 + hash(x * 31 + y) * 0.45) * this.look.tall, 1 + n * 0.12);
    dummy.updateMatrix();
    for (const pool of this.variants[Math.floor(hash(i * 3.3) * this.variants.length)]) pool.add(dummy.matrix);
  }
}
