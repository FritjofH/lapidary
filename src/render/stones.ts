import * as THREE from 'three';
import { SIZE } from '../data/balance';
import { STONE } from '../sim/state';
import { placeStone, stoneGeometry } from './board';
import { Pool } from './pool';

export class StoneView {
  readonly pool: Pool;
  private drawn: string | null = null;
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Object3D) {
    this.pool = new Pool(stoneGeometry(), new THREE.MeshStandardMaterial({ color: '#9c9482', roughness: 0.95, flatShading: true }), SIZE * SIZE, scene, true);
    this.pool.mesh.receiveShadow = true;
  }

  clear() { this.drawn = null; }

  sync(cells: readonly number[]) {
    const stones = cells.flatMap((c, i) => (c === STONE ? [i] : [])), key = stones.join();
    if (key === this.drawn) return;
    this.drawn = key;
    this.pool.begin();
    for (const i of stones) {
      placeStone(this.dummy, i % SIZE, Math.floor(i / SIZE));
      this.pool.add(this.dummy.matrix);
    }
    this.pool.end();
  }
}
