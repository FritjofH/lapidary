import * as THREE from 'three';
import { TICK } from '../data/balance';
import { TOWERS } from '../data/towers';
import type { CombatEvent, Creep, Shot } from '../sim/combat';
import { toWorld } from './board';
import { GEM_COLORS } from './palette';
import { Pool } from './pool';

export const FLY_HEIGHT = 1.7;
const colorOf = (kind: string) => new THREE.Color(GEM_COLORS[TOWERS[kind].colors[0]]);
const COLORS = new Map(Object.keys(TOWERS).map((k) => [k, colorOf(k)]));
const GOLD = new THREE.Color('#ffc94d'), BLOOD = new THREE.Color('#b9e06a');

interface Spark { at: THREE.Vector3; v: THREE.Vector3; life: number; size: number; color: THREE.Color }
interface Bolt { line: THREE.LineSegments; life: number }

export const creepPosition = (c: Creep, alpha: number) => {
  const ahead = c.stun > 0 ? 0 : c.speed * TICK * alpha;
  return toWorld(c.x + c.dx * ahead, c.y + c.dy * ahead, c.air ? FLY_HEIGHT : 0);
};

/** Shots in flight, sparks and lightning. */
export class Effects {
  private readonly shots: Pool;
  private readonly sparkPool: Pool;
  private sparks: Spark[] = [];
  private bolts: Bolt[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly scene: THREE.Scene) {
    const glow = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.shots = new Pool(new THREE.OctahedronGeometry(0.11).scale(1, 1, 2.4), glow, 600, scene);
    this.sparkPool = new Pool(new THREE.TetrahedronGeometry(0.07), glow, 900, scene);
  }

  handle(e: CombatEvent) {
    if (e.type === 'hit') this.burst(toWorld(e.x, e.y, e.air ? FLY_HEIGHT : 0.3), COLORS.get(e.kind)!, e.crit ? 14 : 3, e.crit ? 4 : 2);
    if (e.type === 'death') this.burst(toWorld(e.creep.x, e.creep.y, e.creep.air ? FLY_HEIGHT : 0.3), e.lucky ? GOLD : BLOOD, e.creep.kind === 'boss' ? 70 : 9, e.creep.kind === 'boss' ? 6 : 2.6);
    if (e.type === 'bolt') this.bolt(e.points.map((p) => toWorld(p.x, p.y, p.air ? FLY_HEIGHT : 0.4)));
  }

  burst(at: THREE.Vector3, color: THREE.Color, count: number, speed: number) {
    for (let i = 0; i < count && this.sparks.length < 900; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
      this.sparks.push({ at: at.clone(), v, life: 1, size: 0.7 + Math.random() * 0.8, color });
    }
  }

  private bolt(points: THREE.Vector3[]) {
    points[0].y = 1;
    const vertices: THREE.Vector3[] = [];
    for (let i = 1; i < points.length; i++) {
      let last = points[i - 1];
      for (let k = 1; k <= 6; k++) {
        const p = points[i - 1].clone().lerp(points[i], k / 6);
        if (k < 6) p.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.45));
        vertices.push(last, p);
        last = p;
      }
    }
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(vertices), new THREE.LineBasicMaterial({ color: new THREE.Color(3, 1.4, 2.2), transparent: true, toneMapped: false }));
    this.scene.add(line);
    this.bolts.push({ line, life: 1 });
  }

  update(dt: number, shots: readonly Shot[], alpha: number, heights: Map<number, number>) {
    this.drawShots(shots, alpha, heights);
    this.drawSparks(dt);
    this.bolts = this.bolts.filter((b) => {
      b.life -= dt * 5;
      (b.line.material as THREE.LineBasicMaterial).opacity = b.life;
      if (b.life > 0) return true;
      this.scene.remove(b.line);
      b.line.geometry.dispose();
      (b.line.material as THREE.Material).dispose();
      return false;
    });
  }

  private drawShots(shots: readonly Shot[], alpha: number, heights: Map<number, number>) {
    this.shots.begin();
    for (const s of shots) {
      const t = Math.min(1, 1 - (s.left - alpha * TICK) / s.time), { x, y, id } = s.from.tower;
      const to = creepPosition(s.to, alpha).add(new THREE.Vector3(0, 0.3, 0));
      this.dummy.position.copy(toWorld(x, y, heights.get(id) ?? 0.8)).lerp(to, t);
      this.dummy.lookAt(to);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.shots.add(this.dummy.matrix, COLORS.get(s.from.def.id));
    }
    this.shots.end();
  }

  private drawSparks(dt: number) {
    this.sparkPool.begin();
    this.sparks = this.sparks.filter((s) => (s.life -= dt * 2.2) > 0);
    for (const s of this.sparks) {
      s.v.y -= 9 * dt;
      s.at.addScaledVector(s.v, dt);
      if (s.at.y < 0.04) { s.at.y = 0.04; s.v.set(s.v.x * 0.5, -s.v.y * 0.4, s.v.z * 0.5); }
      this.dummy.position.copy(s.at);
      this.dummy.rotation.set(s.life * 9, s.life * 7, 0);
      this.dummy.scale.setScalar(s.size * s.life);
      this.dummy.updateMatrix();
      this.sparkPool.add(this.dummy.matrix, s.color);
    }
    this.sparkPool.end();
  }
}
