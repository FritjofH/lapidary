import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAX_MVP, type Point } from '../data/balance';
import { slateDef, type SlateKind } from '../data/slates';
import { TOWERS, type Effect, type TowerDef } from '../data/towers';
import { isHuge, type CombatEvent, type Creep } from '../sim/combat';
import type { Spot } from '../foe';
import type { Game } from '../sim/game';
import { inside, Track } from '../sim/grid';
import type { Hover } from '../preview';
import type { Settings } from '../settings';
import type { GameState, Tower } from '../sim/state';
import { emptyCells, ROCK, type Board } from '../sim/board';
import { boardOf } from '../sim/makeBoard';
import { buildMarks, MID, setMarks, toWorld } from './board';
import { CreepLights } from './creepLights';
import { CreepView } from './creeps';
import { creepPosition, Effects } from './effects';
import { SUN } from './gemMaterial';
import { buildTower, type TowerModel } from './gemMeshes';
import { Glows } from './glow';
import { Ground } from './ground';
import { GEM_COLORS } from './palette';
import { PlanView } from './plans';
import { Pool } from './pool';
import { buildScenery } from './scenery';
import { buildSlate, SlateView } from './slates';
import './shadowEdge';
import { StoneView } from './stones';

const HOARD = new THREE.Color('#ffb040'), FIRE = new THREE.Color('#ff5a1a');
const PATH = new THREE.Color('#fff0c4'), PATH_NEW = new THREE.Color('#7df0c8');
const HAZE = '#b5cfc0';
const HOME = { target: [0, 0, 0.8], position: [0, 39, 25] } as const;

function ringMesh(color: string, opacity: number, inner = 0.975) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  mesh.visible = false;
  return mesh;
}
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
/** Half the width of a creep, in cells. */
const bodyOf = (c: Creep) => (isHuge(c) ? 1.2 : 0.45);
const reach = (e: Effect) => ('radius' in e && e.k !== 'cleave' ? e.radius : 0);

interface Ringed extends Point { def: TowerDef }

export interface Frame { dt: number; alpha: number; selected: number | null; foe: Creep | null; hover: Hover | null; /** Good places to build, for a new player. */ marks: readonly Point[]; /** Towers that the marked recipe is about. */ planned: ReadonlySet<number> }

/** Draws a game. It reads the game and never changes it. */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);
  readonly controls: OrbitControls;
  private readonly scene = new THREE.Scene();
  private readonly creeps: CreepView;
  private readonly creepLights: CreepLights;
  private readonly effects: Effects;
  private readonly glows: Glows;
  private readonly stones: StoneView;
  private readonly slates: SlateView;
  /** The slate about to be laid. */
  private sample: { key: string; model: THREE.Object3D } | null = null;
  private readonly arrows: Pool;
  private readonly marks: Pool;
  private readonly plans: PlanView;
  private readonly towers = new Map<number, TowerModel & Point & { kind: string; halo: THREE.Mesh; born: number; color: THREE.Color; burn: number }>();
  private readonly heights = new Map<number, number>();
  private readonly dummy = new THREE.Object3D();
  private readonly ahead = new THREE.Vector3();
  private readonly ghost: THREE.Mesh;
  private readonly rangeRing = ringMesh('#fff1c9', 0.75);
  private readonly auraRing = ringMesh('#7df0c8', 0.6);
  private readonly foeRing = ringMesh('#ffcf56', 0.95, 0.86);
  private readonly points = buildMarks();
  private readonly hoard = this.points.getObjectByName('hoard')!;
  private readonly rocks: StoneView;
  private board: Board | null = null;
  private track: Track | null = null;
  private readonly sun = new THREE.DirectionalLight('#ffe9c2', 2.9);
  private readonly scenery = buildScenery();
  private readonly ground = new Ground();
  private drawnCells: readonly number[] = [];
  private drawnRoute: Point[] | null = null;
  private quality: Settings['quality'] | null = null;
  private showPath = true;
  private canShake = true;
  private sharper = 1;
  private shadowsUntil = 0.5;
  private time = 0;
  private shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scene.background = new THREE.Color(HAZE);
    this.scene.fog = new THREE.Fog(HAZE, 55, 125);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.4;
    this.addLights();

    this.scene.add(this.points, this.ground.mesh, this.scenery.root, this.rangeRing, this.auraRing, this.foeRing);
    this.stones = new StoneView(this.scene);
    this.rocks = new StoneView(this.scene, ROCK, { color: '#d3cfa4', tall: 1.5 });
    const arrow = new THREE.Shape([new THREE.Vector2(0.2, 0), new THREE.Vector2(-0.1, 0.13), new THREE.Vector2(-0.03, 0), new THREE.Vector2(-0.1, -0.13)]);
    this.arrows = new Pool(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }), 900, this.scene);
    this.marks = new Pool(new THREE.BoxGeometry(0.86, 0.05, 0.86), new THREE.MeshBasicMaterial({ color: '#6dffc4', transparent: true, opacity: 0.55, toneMapped: false }), 5, this.scene);
    this.plans = new PlanView(this.scene);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.06, 0.94), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, toneMapped: false }));
    this.scene.add(this.ghost);
    this.creeps = new CreepView(this.scene);
    this.glows = new Glows(1500, this.scene);
    this.creepLights = new CreepLights(this.glows, this.creeps);
    this.effects = new Effects(this.scene, this.glows);
    this.slates = new SlateView(this.scene, this.glows);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, screenSpacePanning: false, minDistance: 7, maxDistance: 60, maxPolarAngle: 1.25, minPolarAngle: 0.05 });
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.resetCamera();

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private addLights() {
    const sun = this.sun;
    sun.position.copy(SUN).multiplyScalar(35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 28, bottom: -28, near: 1, far: 90 });
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, new THREE.HemisphereLight('#bcdcff', '#6f7f3c', 2.1));
  }

  apply(s: Settings) {
    this.showPath = s.showPath;
    this.canShake = s.screenShake;
    this.sun.castShadow = s.quality !== 'low';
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
  }

  resetCamera() {
    const back = Math.max(1, 1.25 / this.camera.aspect);
    this.controls.target.set(...HOME.target);
    this.camera.position.set(HOME.position[0], HOME.position[1] * back, HOME.position[2] * back);
    this.controls.update();
    this.camera.updateMatrixWorld();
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
    this.goTowards({ x, y }, 0.35);
  }

  /** Moves the camera a part of the way to a cell, or all of it. */
  goTowards({ x, y }: Point, part = 1) {
    const move = toWorld(x, y).sub(this.controls.target).setY(0).multiplyScalar(part);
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

  /** The place on the ground under a screen position, in cells and parts of them. Null beside the board. */
  groundAt(clientX: number, clientY: number): Point | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return at && inside(Math.round(at.x + MID), Math.round(at.z + MID)) ? { x: at.x + MID, y: at.z + MID } : null;
  }

  toScreen(x: number, y: number) {
    const p = toWorld(x, y, 0.1).project(this.camera);
    return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
  }

  spotsOf(creeps: readonly Creep[], alpha: number): Spot[] {
    const pixels = innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return creeps.map((creep) => {
      const radius = bodyOf(creep), at = creepPosition(creep, alpha).add(new THREE.Vector3(0, radius * 0.6, 0)), away = at.distanceTo(this.camera.position), p = at.project(this.camera);
      return { creep, x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight, radius: (radius * pixels) / away };
    });
  }

  clear() {
    for (const [id, model] of this.towers) this.removeTower(id, model.root);
    this.stones.clear();
    this.slates.clear();
    this.creeps.clear();
    this.drawnCells = [];
  }

  render(game: Game, { dt, alpha, selected, foe, hover, marks, planned }: Frame) {
    this.time += dt;
    const combat = game.state.phase === 'wave' ? game.combat : null;
    this.glows.begin(this.camera);
    this.syncTowers(game.state.towers, dt);
    this.syncBoard(game, hover, dt);
    this.slates.update(game.state.slates, this.time);
    this.syncRings(this.ringed(game.state, selected, hover));
    this.syncFoe(foe, alpha);
    this.drawMarks(marks);
    this.plans.update([...planned].flatMap((id) => this.towers.get(id) ?? []), this.time);
    this.drawPath(game.route, hover);
    this.creeps.update(combat?.creeps ?? [], alpha, dt, this.camera);
    this.creepLights.update(combat?.creeps ?? [], alpha, this.time);
    for (const e of game.combat?.events ?? []) this.react(e);
    this.effects.update(dt, combat?.shots ?? [], alpha, this.heights);
    this.scenery.update(this.time);
    this.hoard.rotation.y = this.time;
    this.glows.add(this.hoard.getWorldPosition(new THREE.Vector3()), 2.4, HOARD, 0.8);
    this.glows.end();
    this.controls.target.clamp(new THREE.Vector3(-MID, 0, -MID), new THREE.Vector3(MID, 0, MID));
    this.controls.update();
    this.drawShaken(dt);
  }

  /** Another game can be on another board. */
  private setBoard(board: Board) {
    if (board === this.board) return;
    this.board = board;
    const cells = emptyCells(board);
    setMarks(this.points, board.waypoints);
    this.rocks.sync(cells);
    this.ground.setPonds(cells);
  }

  private syncBoard({ state, route }: Game, hover: Hover | null, dt: number) {
    const { cells, phase } = state, { drawnCells } = this;
    this.setBoard(boardOf(state));
    if (route !== this.drawnRoute || !same(cells, drawnCells)) {
      this.drawnCells = cells.slice();
      this.drawnRoute = route;
      this.shadowsUntil = this.time + 0.5;
      this.stones.sync(cells);
      this.ground.setCells(cells);
      this.ground.setRoute(route);
    }
    this.ground.setCursor(hover && (phase === 'place' || hover.slate) ? toWorld(hover.x, hover.y) : null, dt);
    this.ground.update(dt);
  }

  private react(e: CombatEvent) {
    this.effects.handle(e);
    if (e.type === 'death') this.creeps.fell(e.creep);
    if (e.type === 'leak') this.jolt(0.12 + e.damage * 0.01);
    if (e.type === 'shed') this.jolt(0.35);
  }

  private jolt(strength: number) {
    if (this.canShake) this.shake = Math.min(0.5, this.shake + strength);
  }

  /** Only buildings cast real shadows, so they are redrawn for a moment after something was built and then kept. */
  private drawShadows() {
    this.renderer.shadowMap.needsUpdate = this.time < this.shadowsUntil;
  }

  private drawShaken(dt: number) {
    const home = this.camera.position.clone();
    if (this.shake > 0.005) this.camera.position.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.shake));
    this.shake *= Math.exp(-dt * 7);
    this.drawShadows();
    this.scenery.show(this.camera, this.renderer.shadowMap.needsUpdate);
    this.renderer.render(this.scene, this.camera);
    this.camera.position.copy(home);
  }

  private removeTower(id: number, root: THREE.Object3D) {
    this.scene.remove(root);
    this.towers.delete(id);
    this.heights.delete(id);
  }

  private addTower(t: Tower) {
    const model = buildTower(TOWERS[t.kind]);
    const def = TOWERS[t.kind], color = new THREE.Color(GEM_COLORS[def.colors[0]]);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.64, 32).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
    model.root.add(halo);
    model.root.position.copy(toWorld(t.x, t.y));
    this.scene.add(model.root);
    this.heights.set(t.id, model.height);
    this.towers.set(t.id, { ...model, kind: t.kind, x: t.x, y: t.y, halo, born: this.time, color: def.colors[0] === 'D' ? color.clone().multiplyScalar(0.45) : color, burn: Math.max(0, ...def.effects.map((e) => (e.k === 'burn' ? e.radius : 0))) });
    this.effects.burst(toWorld(t.x, t.y, model.height), color, 12, 2.5);
  }

  private syncTowers(towers: readonly Tower[], dt: number) {
    const live = new Set(towers.map((t) => t.id));
    for (const [id, model] of this.towers) if (!live.has(id)) this.removeTower(id, model.root);
    for (const t of towers) {
      const old = this.towers.get(t.id);
      if (old && (old.kind !== t.kind || old.x !== t.x || old.y !== t.y)) this.removeTower(t.id, old.root);
      if (!this.towers.has(t.id)) this.addTower(t);
      const model = this.towers.get(t.id)!, age = Math.min(1, (this.time - model.born) * 3.5);
      model.gem.rotation.y += dt * (t.fresh ? 1.6 : 0.5);
      model.gem.position.y = model.height + Math.sin(this.time * 1.8 + t.id) * 0.04 + (1 - age) ** 2 * 1.4;
      model.halo.visible = t.fresh || t.mvp >= MAX_MVP;
      model.halo.scale.setScalar(t.fresh ? 1.05 + Math.sin(this.time * 5) * 0.08 : 1.1);
      this.lightTower(t, model);
    }
  }

  /** Coloured light round the gem and on the ground, and the heat of towers that burn. */
  private lightTower({ x, y, kind, id }: Tower, { gem, color, burn }: { gem: THREE.Object3D; color: THREE.Color; burn: number }) {
    const at = toWorld(x, y, gem.position.y), quality = TOWERS[kind].gem?.quality ?? 6, beat = 1 + Math.sin(this.time * 2.2 + id) * 0.12;
    this.glows.pour(at.x, at.z, 1.8 + quality * 0.16, color, 0.3 * beat);
    // Behind the gem as the camera sees it, so that the light surrounds the gem and does not cover it.
    at.addScaledVector(this.camera.getWorldDirection(this.ahead), 0.6);
    this.glows.add(at, 1.4 + quality * 0.17, color, (0.35 + quality * 0.06) * beat);
    if (burn > 0) this.glows.pour(at.x, at.z, burn * 2.1, FIRE, 0.17 + Math.sin(this.time * 5 + id) * 0.04);
  }

  /** What the rings go round: the slate about to be laid, or else the selected tower or slate. */
  private ringed({ towers, slates }: GameState, selected: number | null, hover: Hover | null): Ringed | null {
    if (hover?.slate) return { x: hover.x, y: hover.y, def: slateDef(hover.slate, hover.power ?? 2) };
    const slate = slates.find((s) => s.id === selected);
    if (slate) return { x: slate.x, y: slate.y, def: slateDef(slate.kind, slate.power) };
    const tower = towers.find((t) => t.id === selected);
    return tower ? { x: tower.x, y: tower.y, def: TOWERS[tower.kind] } : null;
  }

  private syncRings(at: Ringed | null) {
    this.rangeRing.visible = this.auraRing.visible = false;
    if (!at) return;
    const { x, y, def } = at, aura = Math.max(0, ...def.effects.map(reach));
    for (const [ring, radius] of [[this.rangeRing, def.damage > 0 ? def.range : 0], [this.auraRing, aura]] as const) {
      ring.visible = radius > 0;
      ring.position.copy(toWorld(x, y, def.damage > 0 ? 0.07 : 0.12));
      ring.scale.setScalar(Math.max(radius, 0.01));
    }
  }

  /** On the ground, also below a flyer. */
  private syncFoe(foe: Creep | null, alpha: number) {
    this.foeRing.visible = foe !== null;
    if (!foe) return;
    this.foeRing.position.copy(creepPosition(foe, alpha)).setY(0.09);
    this.foeRing.scale.setScalar(bodyOf(foe) * 1.35);
  }

  private drawMarks(marks: readonly Point[]) {
    this.marks.begin();
    for (const { x, y } of marks) {
      this.dummy.position.copy(toWorld(x, y, 0.05));
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(0.9 + Math.sin(this.time * 4) * 0.1);
      this.dummy.updateMatrix();
      this.marks.add(this.dummy.matrix);
    }
    this.marks.end();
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
    this.showSample(hover);
    if (!hover) return;
    this.ghost.position.copy(toWorld(hover.x, hover.y, 0.05));
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(hover.ok ? '#6dffc4' : '#ff4a3a');
  }

  /** Shows the slate itself on the cell it would lie on. */
  private showSample(hover: Hover | null) {
    const key = hover?.slate ? `${hover.slate} ${hover.power}` : null;
    if (this.sample && this.sample.key !== key) this.dropSample(this.sample.model);
    this.ghost.scale.setScalar(key ? 1.2 : 1);
    if (hover?.slate) this.sampleOf(key!, hover.slate, hover.power).position.copy(toWorld(hover.x, hover.y, 0.04));
  }

  private dropSample(model: THREE.Object3D) {
    this.scene.remove(model);
    this.sample = null;
  }

  private sampleOf(key: string, kind: SlateKind, power = 2) {
    if (!this.sample) {
      this.sample = { key, model: buildSlate(kind, power) };
      this.scene.add(this.sample.model);
    }
    return this.sample.model;
  }

  private trackOf(route: Point[]): Track {
    if (!this.track || this.track.points !== route) this.track = new Track(route);
    return this.track;
  }

  private drawArrows(track: Track, color: THREE.Color) {
    for (let d = (this.time * 1.2) % 1; d < track.length; d += 1) {
      const p = track.at(d);
      // To the right of the middle, so that a way in and a way out keep apart.
      this.dummy.position.copy(toWorld(p.x - p.dy * 0.2, p.y + p.dx * 0.2, 0.045));
      this.dummy.rotation.set(0, Math.atan2(-p.dy, p.dx), 0);
      this.dummy.scale.setScalar(0.65);
      this.dummy.updateMatrix();
      this.arrows.add(this.dummy.matrix, color);
    }
  }
}
