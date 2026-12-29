import * as THREE from 'three';
import { TICK } from '../data/balance';
import { TOWERS, type GemType } from '../data/towers';
import type { CreepKind } from '../data/waves';
import type { CombatEvent, Creep, Shot } from '../sim/combat';
import { toWorld } from './board';
import type { Glows } from './glow';
import { GEM_COLORS } from './palette';
import { Pool } from './pool';

export const FLY_HEIGHT = 1.7;
const colorOf = (kind: string) => new THREE.Color(GEM_COLORS[TOWERS[kind].colors[0]]);
const COLORS = new Map(Object.keys(TOWERS).map((k) => [k, colorOf(k)]));
const GOLD = new THREE.Color('#ffc94d'), BLOOD = new THREE.Color('#b9e06a');

/** How the shots of each gem fly: `size` across and along, glow, how far the trail reaches back, and how high they arc. */
interface ShotStyle { size: [number, number]; glow: number; trail: number; arc: number }
const SHOTS: Record<GemType, ShotStyle> = {
  B: { size: [0.9, 3.2], glow: 0.7, trail: 0.5, arc: 0 }, D: { size: [0.7, 4.5], glow: 0.7, trail: 0.7, arc: 0 },
  E: { size: [1.3, 1.3], glow: 0.9, trail: 0.4, arc: 0.4 }, G: { size: [1.5, 1.7], glow: 0.7, trail: 0.4, arc: 0.9 },
  P: { size: [1, 2.6], glow: 0.7, trail: 0.4, arc: 0 }, Q: { size: [0.6, 3], glow: 0.5, trail: 0.4, arc: 0 },
  R: { size: [1.7, 2], glow: 1.3, trail: 0.7, arc: 0.7 }, Y: { size: [0.6, 5], glow: 0.7, trail: 0.8, arc: 0 },
};
const shotOf = (kind: string) => SHOTS[TOWERS[kind].colors[0]];
const LIGHTNING = new THREE.Color('#ff7ad0');

const SHARDS = [new THREE.Color('#d8b0ff'), new THREE.Color('#8fb4dc'), new THREE.Color('#ffcf4a')];
const HUGE: Partial<Record<CreepKind, number>> = { boss: 1, packrat: 1, test: 1, final: 2 };
/** How far and how fast a shockwave runs. */
const WAVE = { reach: 6.5, time: 0.7 };

interface Wave { at: THREE.Vector3; age: number; color: THREE.Color }
interface Flash { at: THREE.Vector3; size: number; life: number; color: THREE.Color }
interface Spark { at: THREE.Vector3; v: THREE.Vector3; life: number; size: number; color: THREE.Color }
interface Bolt { points: THREE.Vector3[]; life: number }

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
  private flashes: Flash[] = [];
  private waves: Wave[] = [];
  private readonly wavePool: Pool;
  private readonly faded = new THREE.Color();
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, private readonly glows: Glows) {
    const glow = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.shots = new Pool(new THREE.OctahedronGeometry(0.1), glow, 600, scene);
    this.sparkPool = new Pool(new THREE.TetrahedronGeometry(0.07), glow, 900, scene);
    const ring = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);
    this.wavePool = new Pool(ring, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }), 12, scene);
    this.wavePool.mesh.renderOrder = 3;
  }

  handle(e: CombatEvent) {
    if (e.type === 'hit') this.hit(e);
    if (e.type === 'death') this.death(e);
    if (e.type === 'shed') this.shed(e.creep);
    if (e.type === 'bolt') this.bolt(e.points.map((p) => toWorld(p.x, p.y, p.air ? FLY_HEIGHT : 0.4)));
  }

  private hit(e: Extract<CombatEvent, { type: 'hit' }>) {
    const at = toWorld(e.x, e.y, e.air ? FLY_HEIGHT : 0.3), color = COLORS.get(e.kind)!;
    this.burst(at, color, e.crit ? 14 : 3, e.crit ? 4 : 2);
    this.flash(at, e.crit ? 2.6 : shotOf(e.kind).glow * 1.5, color);
  }

  private death({ creep, lucky }: Extract<CombatEvent, { type: 'death' }>) {
    const at = toWorld(creep.x, creep.y, creep.air ? FLY_HEIGHT : 0.3), color = lucky || creep.gilded ? GOLD : BLOOD, huge = HUGE[creep.kind];
    if (huge) this.crash(at, color, huge);
    else this.burst(at, color, 9, 2.6);
    if (lucky) this.flash(at, 3, GOLD);
    if (creep.kind === 'final') this.shed(creep);
  }

  private crash(at: THREE.Vector3, color: THREE.Color, size: number) {
    this.burst(at, color, 70 * size, 5 + size);
    this.flash(at, 7 + 2 * size, GOLD);
  }

  /** The last boss breaks out of its coat: shards fly and a shockwave runs over the ground. */
  private shed({ x, y }: Creep) {
    const at = toWorld(x, y, 1.6);
    for (const color of SHARDS) this.burst(at, color, 45, 8);
    this.flash(at, 10, SHARDS[0]);
    this.waves.push({ at: toWorld(x, y, 0.1), age: 0, color: SHARDS[0] });
  }

  private drawWaves(dt: number) {
    this.wavePool.begin();
    this.waves = this.waves.filter((w) => (w.age += dt / WAVE.time) < 1);
    for (const { at, age, color } of this.waves) {
      this.dummy.position.copy(at);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1).multiplyScalar(0.5 + WAVE.reach * (1 - (1 - age) ** 2));
      this.dummy.updateMatrix();
      this.wavePool.add(this.dummy.matrix, this.faded.copy(color).multiplyScalar((1 - age) * 0.75));
    }
    this.wavePool.end();
  }

  private flash(at: THREE.Vector3, size: number, color: THREE.Color) {
    if (this.flashes.length < 120) this.flashes.push({ at, size, life: 1, color });
  }

  burst(at: THREE.Vector3, color: THREE.Color, count: number, speed: number) {
    for (let i = 0; i < count && this.sparks.length < 900; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
      this.sparks.push({ at: at.clone(), v, life: 1, size: 0.7 + Math.random() * 0.8, color });
    }
  }

  /** Lightning is a jagged string of lights. */
  private bolt(points: THREE.Vector3[]) {
    points[0].y = 1;
    const jagged: THREE.Vector3[] = [];
    for (let i = 1; i < points.length; i++)
      for (let k = 0; k < 10; k++)
        jagged.push(points[i - 1].clone().lerp(points[i], k / 10).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3)));
    this.bolts.push({ points: jagged, life: 1 });
    for (const p of points.slice(1)) this.flash(p, 2, LIGHTNING);
  }

  update(dt: number, shots: readonly Shot[], alpha: number, heights: Map<number, number>) {
    this.drawShots(shots, alpha, heights);
    this.drawSparks(dt);
    this.drawWaves(dt);
    this.bolts = this.bolts.filter((b) => (b.life -= dt * 4) > 0);
    for (const b of this.bolts) for (const p of b.points) this.glows.add(p, 0.75, LIGHTNING, b.life * 1.6);
    this.flashes = this.flashes.filter((f) => (f.life -= dt * 5) > 0);
    for (const f of this.flashes) this.glows.add(f.at, f.size * (1.4 - f.life * 0.6), f.color, f.life);
  }

  private drawShots(shots: readonly Shot[], alpha: number, heights: Map<number, number>) {
    this.shots.begin();
    for (const s of shots) this.drawShot(s, alpha, heights.get(s.from.tower.id) ?? 0.8);
    this.shots.end();
  }

  private drawShot(s: Shot, alpha: number, height: number) {
    const { tower, def } = s.from, style = shotOf(def.id), color = COLORS.get(def.id)!, { dummy } = this;
    const from = toWorld(tower.x, tower.y, height), to = creepPosition(s.to, alpha).add(new THREE.Vector3(0, 0.3, 0));
    const at = (t: number) => { const p = from.clone().lerp(to, t); p.y += style.arc * 4 * t * (1 - t); return p; };
    const t = Math.min(1, 1 - (s.left - alpha * TICK) / s.time), back = style.trail / Math.max(0.5, from.distanceTo(to));
    dummy.position.copy(at(t));
    dummy.lookAt(at(Math.min(1, t + 0.05)).add(new THREE.Vector3(0, 0.0001, 0)));
    dummy.scale.set(style.size[0], style.size[0], style.size[1]);
    dummy.updateMatrix();
    this.shots.add(dummy.matrix, color);
    this.glows.add(dummy.position, style.glow, color);
    for (const k of [1, 2, 3]) if (t > back * k * 0.33) this.glows.add(at(t - back * k * 0.33), style.glow * (1 - k * 0.22), color, 0.7 - k * 0.17);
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
