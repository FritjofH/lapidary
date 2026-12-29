import * as THREE from 'three';
import type { Point } from '../data/balance';
import { toWorld } from './board';
import { Pool } from './pool';

const COLOR = '#ff4fcf';

/** Marks the towers of the recipe a player works towards: a ring at the foot, and an arrow that points down at the gem. */
export class PlanView {
  private readonly rings: Pool;
  private readonly arrows: Pool;
  private readonly at = new THREE.Matrix4();

  constructor(scene: THREE.Object3D) {
    const paint = new THREE.MeshBasicMaterial({ color: COLOR, toneMapped: false });
    this.rings = new Pool(new THREE.RingGeometry(0.6, 0.8, 32).rotateX(-Math.PI / 2), paint, 40, scene);
    this.arrows = new Pool(new THREE.ConeGeometry(0.3, 0.55, 4).rotateX(Math.PI), paint, 40, scene);
  }

  update(towers: readonly (Point & { height: number })[], time: number) {
    this.rings.begin();
    this.arrows.begin();
    for (const { x, y, height } of towers) {
      this.rings.add(this.at.setPosition(toWorld(x, y, 0.09)));
      this.arrows.add(this.at.setPosition(toWorld(x, y, height + 1.05 + Math.sin(time * 4) * 0.08)));
    }
    this.rings.end();
    this.arrows.end();
  }
}
