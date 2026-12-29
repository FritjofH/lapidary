import * as THREE from 'three';
import type { Creep } from '../sim/combat';
import type { CreepView } from './creeps';
import { creepPosition } from './effects';
import type { Glows } from './glow';

const EYES = new THREE.Color('#5dffb0'), GLINT = new THREE.Color('#ffe9a0'), GOLD = new THREE.Color('#ffb62e');
const VIOLET = new THREE.Color('#b05cff'), MOLTEN = new THREE.Color('#ff5a1a');
/** Where the eyes of the colossus are, from its middle. */
const EYE = { ahead: 1.72, up: 1.72, side: 0.26 };
/** Along the back of the last boss: how far ahead of its middle and how high. */
const BACK: [ahead: number, up: number][] = [[0.9, 2.7], [0.1, 2.7], [-0.7, 2.2]];

type Spot = [ahead: number, up: number, side: number];

/** Lights that creatures carry: burning eyes, crystals and the glint of gold. */
export class CreepLights {
  private readonly at = new THREE.Vector3();

  constructor(private readonly glows: Glows, private readonly view: CreepView) {}

  update(creeps: readonly Creep[], alpha: number, time: number) {
    for (const c of creeps) {
      if (c.gilded) this.glint(c, alpha, time);
      if (c.kind === 'test') this.eyes(c, alpha, time);
      if (c.kind === 'final') this.crystals(c, alpha, time);
    }
  }

  /** A point on a creature, in cells ahead of its middle, up, and to its side. */
  private on(c: Creep, alpha: number, [ahead, up, side]: Spot) {
    return this.at.set(ahead, up, side).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.view.heading(c)).add(creepPosition(c, alpha));
  }

  private eyes(c: Creep, alpha: number, time: number) {
    for (const side of [-EYE.side, EYE.side]) this.glows.add(this.on(c, alpha, [EYE.ahead, EYE.up, side]), 0.42, EYES, 1.7 + Math.sin(time * 4) * 0.3);
  }

  private crystals(c: Creep, alpha: number, time: number) {
    const color = c.coat === 'hide' ? MOLTEN : VIOLET, beat = 0.3 + Math.sin(time * 3.2) * 0.08;
    for (const [ahead, up] of BACK) this.glows.add(this.on(c, alpha, [ahead, up, 0]), 1.7, color, beat);
    const { x, z } = this.on(c, alpha, [0, 0, 0]);
    this.glows.pour(x, z, 6.5, color, beat * 1.4);
  }

  /** Two sparkles that wander over the body, and gold light on the ground. */
  private glint(c: Creep, alpha: number, time: number) {
    for (const i of [0, 1]) {
      const t = time * 1.3 + c.id * 0.61 + i * 0.5, spot = Math.floor(t) * 2.4 + c.id, flash = Math.sin((t % 1) * Math.PI) ** 8;
      if (flash > 0.02) this.glows.add(this.on(c, alpha, [Math.sin(spot) * 0.3, 0.45, Math.cos(spot * 1.7) * 0.2]), 0.5, GLINT, flash * 1.6);
    }
    const { x, z } = this.on(c, alpha, [0, 0, 0]);
    this.glows.pour(x, z, 1.7, GOLD, 0.2);
  }
}
