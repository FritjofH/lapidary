import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MAX_MVP, type Point } from '../data/balance';
import { TOWERS, type Effect } from '../data/towers';
import type { Game } from '../sim/game';
import { inside, Track } from '../sim/grid';
import type { Hover } from '../preview';
import type { Settings } from '../settings';
import type { Tower } from '../sim/state';
import { buildBoard, MID, toWorld } from './board';
import { CreepView } from './creeps';
import { Effects } from './effects';
import { buildTower, type TowerModel } from './gemMeshes';
import { Turf } from './foliage';
import { Ground } from './ground';
import { GEM_COLORS } from './palette';
import { Pool } from './pool';
import { buildScenery } from './scenery';
import { StoneView } from './stones';

const PATH = new THREE.Color('#fff0c4'), PATH_NEW = new THREE.Color('#7df0c8');
const HAZE = '#b5cfc0';
const HOME = { target: [0, 0, 0.8], position: [0, 39, 25] } as const;

function ringMesh(color: string, opacity: number) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  mesh.visible = false;
  return mesh;
}
const reach = (e: Effect) => ('radius' in e && e.k !== 'cleave' ? e.radius : 0);

export interface Frame { dt: number; alpha: number; selected: number | null; hover: Hover | null }

/** Draws a game. It reads the game and never changes it. */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);
  readonly controls: OrbitControls;
  private readonly scene = new THREE.Scene();
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly creeps: CreepView;
  private readonly effects: Effects;
  private readonly stones: StoneView;
  private readonly arrows: Pool;
  private readonly towers = new Map<number, TowerModel & { kind: string; halo: THREE.Mesh; born: number }>();
  private readonly heights = new Map<number, number>();
  private readonly dummy = new THREE.Object3D();
  private readonly ghost: THREE.Mesh;
  private readonly rangeRing = ringMesh('#fff1c9', 0.75);
  private readonly auraRing = ringMesh('#7df0c8', 0.6);
  private readonly hoard: THREE.Object3D;
  private track: Track | null = null;
  private readonly sun = new THREE.DirectionalLight('#ffe9c2', 2.9);
  private readonly scenery = buildScenery();
  private readonly ground = new Ground();
  private readonly turf = new Turf();
  private drawnCells: string | null = null;
  private drawnRoute: Point[] | null = null;
  private quality: Settings['quality'] | null = null;
  private showPath = true;
  private canShake = true;
  private sharper = 1;
  private time = 0;
  private shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scene.background = new THREE.Color(HAZE);
    this.scene.fog = new THREE.Fog(HAZE, 55, 125);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.4;
    this.addLights();

    const board = buildBoard();
    this.scene.add(board, this.ground.mesh, this.turf.root, this.scenery.root, this.rangeRing, this.auraRing);
    this.hoard = board.getObjectByName('hoard')!;
    this.stones = new StoneView(this.scene);
    const arrow = new THREE.Shape([new THREE.Vector2(0.2, 0), new THREE.Vector2(-0.1, 0.13), new THREE.Vector2(-0.03, 0), new THREE.Vector2(-0.1, -0.13)]);
    this.arrows = new Pool(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }), 900, this.scene);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.06, 0.94), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, toneMapped: false }));
    this.scene.add(this.ghost);
    this.creeps = new CreepView(this.scene);
    this.effects = new Effects(this.scene);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, screenSpacePanning: false, minDistance: 7, maxDistance: 60, maxPolarAngle: 1.25, minPolarAngle: 0.05 });
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.resetCamera();

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.45, 1.05);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private addLights() {
    const sun = this.sun;
    sun.position.set(-22, 27, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 28, bottom: -28, near: 1, far: 90 });
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, new THREE.HemisphereLight('#bcdcff', '#6f7f3c', 1.3));
  }

  apply(s: Settings) {
    this.showPath = s.showPath;
    this.canShake = s.screenShake;
    this.bloom.enabled = s.quality !== 'low';
    this.sun.castShadow = s.quality !== 'low';
    this.turf.root.visible = s.quality !== 'low';
    if (s.quality !== this.quality) this.setRatio(Math.min(devicePixelRatio, { low: 1, medium: 1.5, high: 2 }[s.quality]));
    this.quality = s.quality;
  }

  /** Trades sharpness for speed on graphics cards that cannot keep up. Lasts until the quality setting changes. */
  lowerResolution() {
    const ratio = this.renderer.getPixelRatio();
    this.sharper = ratio;
    if (ratio > 0.8) this.setRatio(Math.max(0.8, ratio * 0.85));
  }

  undoLowerResolution() { this.setRatio(this.sharper); }

  private setRatio(ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.resize();
  }

  /** The slow camera move behind the title. */
  drift(dt: number) {
    const at = this.camera.position.sub(this.controls.target).setLength(27);
    at.y = 14;
    at.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.04);
    this.controls.target.set(0, 0, -9);
    this.camera.position.copy(at).add(this.controls.target);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    // Bloom is a blur, so half the resolution looks the same.
    const ratio = this.renderer.getPixelRatio() / 2;
    this.bloom.setSize(w * ratio, h * ratio);
  }

  resetCamera() {
    const back = Math.max(1, 1.25 / this.camera.aspect);
    this.controls.target.set(...HOME.target);
    this.camera.position.set(HOME.position[0], HOME.position[1] * back, HOME.position[2] * back);
  }

  pan(right: number, down: number, dt: number) {
    const speed = this.camera.position.distanceTo(this.controls.target) * 0.9 * dt;
    const ahead = new THREE.Vector3().subVectors(this.controls.target, this.camera.position).setY(0).normalize();
    const move = new THREE.Vector3(-ahead.z, 0, ahead.x).multiplyScalar(right * speed).addScaledVector(ahead, -down * speed);
    this.controls.target.add(move);
    this.camera.position.add(move);
  }

  orbit(angle: number, zoom: number) {
    const arm = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).multiplyScalar(zoom);
    this.camera.position.copy(arm).add(this.controls.target);
  }

  /** Moves the camera when a cell is off screen or under the panels. */
  reveal({ x, y }: Point) {
    const at = this.toScreen(x, y), clear = (v: number, size: number) => Math.min(v, size - v) > 90;
    if (clear(at.x, innerWidth) && clear(at.y, innerHeight)) return;
    const move = toWorld(x, y).sub(this.controls.target).setY(0).multiplyScalar(0.35);
    this.controls.target.add(move);
    this.camera.position.add(move);
  }

  /** The cell under a screen position. Gems are taller than the ground, so they are tested first. */
  pick(clientX: number, clientY: number): Point | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const hit = ray.intersectObjects([...this.towers.values()].map((t) => t.root), true)[0];
    const at = hit?.object.getWorldPosition(new THREE.Vector3()) ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!at) return null;
    const x = Math.round(at.x + MID), y = Math.round(at.z + MID);
    return inside(x, y) ? { x, y } : null;
  }

  toScreen(x: number, y: number) {
    const p = toWorld(x, y, 0.1).project(this.camera);
    return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
  }

  clear() {
    for (const [id, model] of this.towers) this.removeTower(id, model.root);
    this.stones.clear();
    this.drawnCells = null;
  }

  render(game: Game, { dt, alpha, selected, hover }: Frame) {
    this.time += dt;
    const combat = game.state.phase === 'wave' ? game.combat : null;
    this.syncTowers(game.state.towers, dt);
    this.syncBoard(game, hover, dt);
    this.syncRings(game.state.towers.find((t) => t.id === selected));
    this.drawPath(game.route, hover);
    this.creeps.update(combat?.creeps ?? [], alpha, this.time, this.camera);
    for (const e of game.combat?.events ?? []) {
      this.effects.handle(e);
      if (e.type === 'leak' && this.canShake) this.shake = Math.min(0.5, this.shake + 0.12 + e.damage * 0.01);
    }
    this.effects.update(dt, combat?.shots ?? [], alpha, this.heights);
    this.scenery.update(this.time);
    this.hoard.rotation.y = this.time;
    this.controls.target.clamp(new THREE.Vector3(-MID, 0, -MID), new THREE.Vector3(MID, 0, MID));
    this.controls.update();
    this.drawShaken(dt);
  }

  private syncBoard({ state: { cells, phase }, route }: Game, hover: Hover | null, dt: number) {
    const key = cells.join();
    if (key !== this.drawnCells || route !== this.drawnRoute) {
      this.drawnCells = key;
      this.drawnRoute = route;
      this.stones.sync(cells);
      this.ground.setCells(cells);
      this.ground.setRoute(route);
      this.turf.sync(cells, route);
    }
    this.ground.setCursor(hover && phase === 'place' ? toWorld(hover.x, hover.y) : null, dt);
    this.ground.update(dt);
  }

  private drawShaken(dt: number) {
    const home = this.camera.position.clone();
    if (this.shake > 0.005) this.camera.position.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.shake));
    this.shake *= Math.exp(-dt * 7);
    this.composer.render();
    this.camera.position.copy(home);
  }

  private removeTower(id: number, root: THREE.Object3D) {
    this.scene.remove(root);
    this.towers.delete(id);
    this.heights.delete(id);
  }

  private addTower(t: Tower) {
    const model = buildTower(TOWERS[t.kind]);
    const color = GEM_COLORS[TOWERS[t.kind].colors[0]];
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.52, 32).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
    model.root.add(halo);
    model.root.position.copy(toWorld(t.x, t.y));
    this.scene.add(model.root);
    this.heights.set(t.id, model.height);
    this.towers.set(t.id, { ...model, kind: t.kind, halo, born: this.time });
    this.effects.burst(toWorld(t.x, t.y, model.height), new THREE.Color(color), 12, 2.5);
  }

  private syncTowers(towers: readonly Tower[], dt: number) {
    const live = new Set(towers.map((t) => t.id));
    for (const [id, model] of this.towers) if (!live.has(id)) this.removeTower(id, model.root);
    for (const t of towers) {
      const old = this.towers.get(t.id);
      if (old && old.kind !== t.kind) this.removeTower(t.id, old.root);
      if (!this.towers.has(t.id)) this.addTower(t);
      const model = this.towers.get(t.id)!, age = Math.min(1, (this.time - model.born) * 3.5);
      model.gem.rotation.y += dt * (t.fresh ? 1.6 : 0.5);
      model.gem.position.y = model.height + Math.sin(this.time * 1.8 + t.id) * 0.04 + (1 - age) ** 2 * 1.4;
      model.shards.rotation.y -= dt * 1.1;
      model.halo.visible = t.fresh || t.mvp >= MAX_MVP;
      model.halo.scale.setScalar(t.fresh ? 1.05 + Math.sin(this.time * 5) * 0.08 : 1.1);
    }
  }

  private syncRings(tower: Tower | undefined) {
    this.rangeRing.visible = this.auraRing.visible = false;
    if (!tower) return;
    const def = TOWERS[tower.kind], aura = Math.max(0, ...def.effects.map(reach));
    for (const [ring, radius] of [[this.rangeRing, def.damage > 0 ? def.range : 0], [this.auraRing, aura]] as const) {
      ring.visible = radius > 0;
      ring.position.copy(toWorld(tower.x, tower.y, 0.07));
      ring.scale.setScalar(Math.max(radius, 0.01));
    }
  }

  private drawPath(route: Point[], hover: Hover | null) {
    this.drawGhost(hover);
    const preview = hover?.route ?? null;
    this.arrows.begin();
    if (this.showPath || preview) this.drawArrows(this.trackOf(preview ?? route), preview ? PATH_NEW : PATH);
    this.arrows.end();
  }

  private drawGhost(hover: Hover | null) {
    this.ghost.visible = hover !== null;
    if (!hover) return;
    this.ghost.position.copy(toWorld(hover.x, hover.y, 0.05));
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(hover.ok ? '#6dffc4' : '#ff4a3a');
  }

  private trackOf(route: Point[]): Track {
    if (!this.track || this.track.points !== route) this.track = new Track(route);
    return this.track;
  }

  private drawArrows(track: Track, color: THREE.Color) {
    for (let d = (this.time * 1.2) % 1; d < track.length; d += 1) {
      const p = track.at(d);
      this.dummy.position.copy(toWorld(p.x, p.y, 0.045));
      this.dummy.rotation.set(0, Math.atan2(-p.dy, p.dx), 0);
      this.dummy.scale.setScalar(0.8);
      this.dummy.updateMatrix();
      this.arrows.add(this.dummy.matrix, color);
    }
  }
}
