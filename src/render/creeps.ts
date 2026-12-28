import * as THREE from 'three';
import type { CreepKind } from '../data/waves';
import type { Creep } from '../sim/combat';
import { creepGeometry, wingGeometry } from './creepMeshes';
import { creepPosition } from './effects';
import { Pool } from './pool';

const KINDS: CreepKind[] = ['normal', 'swarm', 'fast', 'armored', 'warded', 'flying', 'boss'];
const PLAIN = new THREE.Color(1, 1, 1), POISONED = new THREE.Color(0.55, 1.5, 0.6), SLOWED = new THREE.Color(0.6, 0.85, 1.7), STUNNED = new THREE.Color(1.7, 1.5, 0.6);
const BAR_BACK = new THREE.Color('#10120f'), GOOD = new THREE.Color('#8fe05a'), BAD = new THREE.Color('#ff5a3c');

const tint = (c: Creep) => (c.stun > 0 ? STUNNED : c.poison.left > 0 ? POISONED : c.slow.left > 0 || c.curse.slow > 0 ? SLOWED : PLAIN);

/** A round soft shadow. Moving things use it so that the real shadows can stand still. */
function softShade() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4(0.04, 0.07, 0.02, 0.5 * smoothstep(1.0, 0.2, length(vAt))); }',
  });
}

export class CreepView {
  private readonly bodies = new Map<CreepKind, Pool>();
  private readonly wings: Pool;
  private readonly bars: Pool;
  private readonly shades: Pool;
  private readonly dummy = new THREE.Object3D();
  private readonly turn = new Map<number, number>();

  constructor(scene: THREE.Scene) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, flatShading: true });
    for (const kind of KINDS) this.bodies.set(kind, new Pool(creepGeometry(kind), material, 24, scene));
    this.wings = new Pool(wingGeometry(), new THREE.MeshStandardMaterial({ color: '#efe3c4', side: THREE.DoubleSide, roughness: 0.8, emissive: '#5a4a2a', emissiveIntensity: 0.4 }), 48, scene);
    this.shades = new Pool(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), softShade(), 24, scene);
    this.shades.mesh.renderOrder = 2;
    this.bars = new Pool(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthTest: false, toneMapped: false }), 60, scene);
    this.bars.mesh.renderOrder = 5;
  }

  update(creeps: readonly Creep[], alpha: number, time: number, camera: THREE.Camera) {
    const pools = [...this.bodies.values(), this.wings, this.bars, this.shades];
    for (const p of pools) p.begin();
    for (const c of creeps) this.draw(c, alpha, time, camera);
    for (const p of pools) p.end();
    if (creeps.length === 0) this.turn.clear();
  }

  private draw(c: Creep, alpha: number, time: number, camera: THREE.Camera) {
    const at = creepPosition(c, alpha), d = this.dummy, goal = Math.atan2(-c.dy, c.dx);
    let angle = this.turn.get(c.id) ?? goal;
    angle += Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle)) * 0.2;
    this.turn.set(c.id, angle);
    d.position.copy(at);
    d.position.y += c.stun > 0 ? 0 : Math.abs(Math.sin(c.dist * 7)) * 0.05 + (c.air ? Math.sin(time * 3 + c.id) * 0.12 : 0);
    d.rotation.set(0, angle, 0);
    d.scale.setScalar(1.15);
    d.updateMatrix();
    this.bodies.get(c.kind)!.add(d.matrix, tint(c));
    d.position.set(at.x, 0.05, at.z);
    d.scale.setScalar(c.kind === 'boss' ? 2.6 : 1);
    const body = d.matrix.clone();
    d.updateMatrix();
    this.shades.add(d.matrix);
    if (c.air) this.flap(body, time * 14 + c.id);
    this.bar(c, at, camera);
  }

  private flap(body: THREE.Matrix4, phase: number) {
    const lift = Math.sin(phase) * 0.8;
    for (const side of [1, -1]) {
      const wing = new THREE.Matrix4().makeRotationX(-lift * side).scale(new THREE.Vector3(1, 1, side));
      this.wings.add(wing.premultiply(body));
    }
  }

  private bar(c: Creep, at: THREE.Vector3, camera: THREE.Camera) {
    if (c.hp >= c.maxHp) return;
    const width = c.kind === 'boss' ? 2.4 : 0.8, share = Math.max(0, c.hp / c.maxHp), d = this.dummy;
    const top = at.clone().add(new THREE.Vector3(0, c.kind === 'boss' ? 2.2 : 0.85, 0));
    d.quaternion.copy(camera.quaternion);
    d.position.copy(top);
    d.scale.set(width + 0.06, 0.15, 1);
    d.updateMatrix();
    this.bars.add(d.matrix, BAR_BACK);
    d.position.add(new THREE.Vector3((-width * (1 - share)) / 2, 0, 0.01).applyQuaternion(camera.quaternion));
    d.scale.set(width * share, 0.09, 1);
    d.updateMatrix();
    this.bars.add(d.matrix, share > 0.4 ? GOOD : BAD);
  }
}
