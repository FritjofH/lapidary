import * as THREE from 'three';
import { KIND_INFO, type CreepKind } from '../data/waves';
import type { Creep } from '../sim/combat';
import { FINAL_FIGURES, Herd, type Figure } from './creatures';
import { creepPosition } from './effects';
import { Pool } from './pool';

const FIGURES = new Set<Figure>([...(Object.keys(KIND_INFO) as CreepKind[]), ...Object.values(FINAL_FIGURES)]);
export const figureOf = ({ kind, coat }: Creep): Figure => (kind === 'final' ? FINAL_FIGURES[coat as keyof typeof FINAL_FIGURES] ?? kind : kind);
const PLAIN = new THREE.Color(1, 1, 1), POISONED = new THREE.Color(0.55, 1.5, 0.6), SLOWED = new THREE.Color(0.6, 0.85, 1.7), STUNNED = new THREE.Color(1.7, 1.5, 0.6);
const BAR_BACK = new THREE.Color('#10120f'), GOOD = new THREE.Color('#8fe05a'), BAD = new THREE.Color('#ff5a3c');
/** Creeps alive and dying at once. */
const MOST = 60;
/** Seconds a creep takes to fall, and then to sink into the ground. */
const FALL = 0.55, SINK = 0.5;
const BAR_HEIGHT: Record<CreepKind, number> = { normal: 0.85, swarm: 0.75, fast: 1.1, armored: 0.95, warded: 0.95, flying: 1, boss: 3.4, test: 4, packrat: 2.6, final: 3.8 };
const SHADE: Partial<Record<CreepKind, number>> = { boss: 2.6, packrat: 2.6, test: 3.2, final: 4 };
/** How wide the health bar is, and how deep a body has to sink. */
const BAR_WIDTH: Partial<Record<CreepKind, number>> = { boss: 2.4, packrat: 2.4, test: 3, final: 4 }, DEPTH: Partial<Record<CreepKind, number>> = { boss: 2.2, packrat: 1.8, test: 2.8, final: 4 };

const tint = (c: Creep) => (c.kind === 'test' ? PLAIN : c.stun > 0 ? STUNNED : c.poison.left > 0 ? POISONED : c.slow.left > 0 || c.curse.slow > 0 ? SLOWED : PLAIN);

/** A round soft shadow. Moving things use it so that the real shadows can stand still. */
function softShade() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4(0.04, 0.07, 0.02, 0.5 * smoothstep(1.0, 0.2, length(vAt))); }',
  });
}

interface Fallen { kind: CreepKind; figure: Figure; gilded: boolean; at: THREE.Vector3; angle: number; age: number; color: THREE.Color }

export class CreepView {
  private readonly herds: Map<Figure, Herd>;
  private readonly bars: Pool;
  private readonly shades: Pool;
  private readonly dummy = new THREE.Object3D();
  private readonly turn = new Map<number, number>();
  private fallen: Fallen[] = [];

  constructor(scene: THREE.Scene) {
    this.herds = new Map([...FIGURES].map((kind) => [kind, new Herd(kind, MOST, scene)]));
    this.shades = new Pool(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), softShade(), MOST, scene);
    this.shades.mesh.renderOrder = 2;
    this.bars = new Pool(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthTest: false, toneMapped: false }), MOST * 2, scene);
    this.bars.mesh.renderOrder = 5;
  }

  clear() { this.fallen = []; }

  /** Leaves a body that falls over and sinks away. */
  fell(c: Creep) {
    if (this.fallen.length < MOST / 2) this.fallen.push({ kind: c.kind, figure: figureOf(c), gilded: c.gilded, at: creepPosition(c, 0), angle: Math.atan2(-c.dy, c.dx), age: 0, color: tint(c) });
  }

  update(creeps: readonly Creep[], alpha: number, dt: number, camera: THREE.Camera) {
    const pools = [...this.herds.values(), this.bars, this.shades];
    for (const p of pools) p.begin();
    for (const c of creeps) this.draw(c, alpha, camera);
    this.fallen = this.fallen.filter((f) => (f.age += dt) < FALL + SINK);
    for (const f of this.fallen) this.drawFallen(f);
    for (const p of pools) p.end();
    if (creeps.length === 0) this.turn.clear();
  }

  /** Which way a creep faces on screen, where it turns more slowly than in the rules. */
  heading(c: Creep) { return this.turn.get(c.id) ?? Math.atan2(-c.dy, c.dx); }

  private place(at: THREE.Vector3, angle: number) {
    this.dummy.position.copy(at);
    this.dummy.rotation.set(0, angle, 0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    return this.dummy.matrix;
  }

  private draw(c: Creep, alpha: number, camera: THREE.Camera) {
    const at = creepPosition(c, alpha), goal = Math.atan2(-c.dy, c.dx), herd = this.herds.get(figureOf(c))!;
    let angle = this.heading(c);
    angle += Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle)) * 0.2;
    this.turn.set(c.id, angle);
    // The distance drives the legs: a slowed creep trudges and a stunned one stands still.
    const ahead = c.stun > 0 ? 0 : Math.hypot(at.x - creepPosition(c, 0).x, at.z - creepPosition(c, 0).z);
    herd.walk(this.place(at, angle), (c.dist + ahead) * herd.creature.stride + c.id * 0.37, tint(c), c.gilded);
    this.shade(c.kind, at, 1);
    this.bar(c, at, camera);
  }

  private drawFallen(f: Fallen) {
    const sunk = Math.max(0, f.age - FALL) / SINK, at = f.at.clone();
    at.y = Math.max(0, at.y - f.age * f.age * 9) - sunk * sunk * (DEPTH[f.kind] ?? 0.8);
    this.herds.get(f.figure)!.die(this.place(at, f.angle), f.age / FALL, f.color, f.gilded);
    this.shade(f.kind, at, 1 - sunk);
  }

  private shade(kind: CreepKind, at: THREE.Vector3, size: number) {
    this.dummy.position.set(at.x, 0.05, at.z);
    this.dummy.scale.setScalar(Math.max(0.01, size * (SHADE[kind] ?? 1)));
    this.dummy.updateMatrix();
    this.shades.add(this.dummy.matrix);
  }

  private bar(c: Creep, at: THREE.Vector3, camera: THREE.Camera) {
    if (c.hp >= c.maxHp) return;
    const width = BAR_WIDTH[c.kind] ?? 0.8, share = Math.max(0, c.hp / c.maxHp), d = this.dummy;
    d.quaternion.copy(camera.quaternion);
    d.position.copy(at);
    d.position.y += BAR_HEIGHT[c.kind];
    d.scale.set(width + 0.06, 0.15, 1);
    d.updateMatrix();
    this.bars.add(d.matrix, BAR_BACK);
    d.position.add(new THREE.Vector3((-width * (1 - share)) / 2, 0, 0.01).applyQuaternion(camera.quaternion));
    d.scale.set(width * share, 0.09, 1);
    d.updateMatrix();
    this.bars.add(d.matrix, share > 0.4 ? GOOD : BAD);
  }
}
