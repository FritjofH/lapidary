import * as THREE from 'three';
import { SIZE } from '../data/balance';
import { GEM_COLORS } from './palette';

/*
 * Everything is placed in quarry coordinates: `u` runs clockwise round the board (0 back, 1 right, 2 front, 3 left;
 * the last 35 % of each quarter is the corner) and `s` is the distance out from a square just inside the slab's rim.
 */
const INNER = 17.5, SIDE = 0.65, COLUMNS = 160;
/**
 * The lowest camera (polar angle 1.25) looks down at a slope of 0.332 on a target that is always on the board, so
 * nothing lower than that slope, measured from the board's edge, can hide the board or swallow the camera.
 */
const SIGHT = 0.3;

const NORMALS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const UP = new THREE.Vector3(0, 1, 0);

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const { lerp, smoothstep, clamp } = THREE.MathUtils;

const ceilingAt = (x: number, z: number) => SIGHT * Math.hypot(Math.max(0, Math.abs(x) - SIZE / 2), Math.max(0, Math.abs(z) - SIZE / 2));

class Dice {
  private n: number;
  constructor(seed: number) { this.n = seed * 1000; }
  next() { return hash(this.n++); }
  range(from: number, to: number) { return from + this.next() * (to - from); }
  pick<T>(items: readonly T[]): T { return items[Math.floor(this.next() * items.length)]; }
}

interface Paint { color: THREE.ColorRepresentation; jitter?: number; /** Brightness at the shape's foot. */ foot?: number }

/** Gathers shapes into one vertex-coloured, flat-shaded geometry, so a whole kind of prop costs one draw call. */
class Batch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private faces = 0;

  add(shape: THREE.BufferGeometry, at: THREE.Matrix4, { color, jitter = 0.25, foot = 0.75 }: Paint) {
    const base = new THREE.Color(color), v = new THREE.Vector3(), p = shape.getAttribute('position'), index = shape.index;
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox!;
    for (let i = 0; i < (index ?? p).count; i++) {
      if (i % 3 === 0) this.faces++;
      v.fromBufferAttribute(p, index ? index.getX(i) : i);
      const light = (1 + (hash(this.faces) - 0.5) * jitter) * lerp(foot, 1, (v.y - min.y) / (max.y - min.y || 1));
      v.applyMatrix4(at);
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(base.r * light, base.g * light, base.b * light);
    }
  }

  triangle(corners: readonly THREE.Vector3[], color: THREE.Color) {
    for (const c of corners) {
      this.positions.push(c.x, c.y, c.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }

  mesh(name: string, material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    return mesh;
  }
}

// ---------------------------------------------------------------- terrain

interface Ring { s: number; back: number; front: number; rough: number; bench: number }
const ring = (s: number, back: number, front: number, rough = 0.2, bench = 0): Ring => ({ s, back, front, rough, bench });
const FLOOR = -4.2;
/** The quarry's cross-section, from under the slab outwards. Rings with the same bench number shift together. */
const RINGS: readonly Ring[] = [
  ring(0.9, -1.2, -1.2, 0), ring(1.4, -2.5, -2.5), ring(2.4, -4, -4), ring(4.2, FLOOR, FLOOR - 0.1, 0.12), ring(6.2, FLOOR, FLOOR - 0.2, 0.12),
  ring(8, -4, -4.6, 0.2, 1), ring(8.4, -2.9, -4.9, 0.3, 1), ring(8.9, -1.8, -5.4, 0.2, 1), ring(11, -1.7, -5.6),
  ring(13.2, -1.5, -5.7, 0.2, 2), ring(13.6, -0.2, -6.2, 0.3, 2), ring(14.2, 0.9, -6.8, 0.2, 2), ring(16.4, 1, -7),
  ring(19, 1.1, -7.1, 0.25, 3), ring(19.5, 2.3, -7.6, 0.35, 3), ring(20.2, 3.5, -8.2, 0.25, 3), ring(23, 3.6, -8.4, 0.3),
  ring(26.4, 3.8, -8.5, 0.3, 4), ring(27, 5.1, -9, 0.4, 4), ring(27.8, 6.3, -9.6, 0.3, 4), ring(31.5, 6.4, -9.8, 0.4),
  ring(36, 6.6, -10, 0.4, 5), ring(36.8, 8, -10.5, 0.4, 5), ring(38, 9.2, -11, 0.4, 5), ring(46, 9.6, -11.2, 0.6),
  ring(60, 10.5, -11.5, 0.8), ring(84, 9, -12, 1), ring(128, 5, -13, 1),
];

/** Where quarry coordinates lie on the map, and which way is out. */
function plot(u: number, s: number) {
  const turn = ((u % 4) + 4) % 4, side = Math.floor(turn), f = turn - side;
  const [nx, nz] = NORMALS[side], tx = -nz, tz = nx;
  const along = f < SIDE ? (f / SIDE) * 2 - 1 : 1, bend = f < SIDE ? 0 : ((f - SIDE) / (1 - SIDE)) * (Math.PI / 2);
  const ox = nx * Math.cos(bend) + tx * Math.sin(bend), oz = nz * Math.cos(bend) + tz * Math.sin(bend);
  return { x: (nx + tx * along) * INNER + ox * s, z: (nz + tz * along) * INNER + oz * s, ox, oz };
}

/** Smooth noise that closes on itself round the board, plus square jogs like cut blocks. */
function benchShift(column: number, bench: number) {
  if (bench === 0) return 0;
  const cell = column / 8, i = Math.floor(cell), t = smoothstep(cell - i, 0, 1), n = COLUMNS / 8;
  const wave = lerp(hash((i % n) + bench * 97), hash(((i + 1) % n) + bench * 97), t);
  const jog = hash(Math.floor(column / 3) + bench * 331);
  return ((wave - 0.5) * 1.1 + (jog - 0.5) * 0.7) * (0.8 + bench * 0.3);
}

function terrainPoint(r: number, c: number) {
  const column = c % COLUMNS, { s, back, front, rough, bench } = RINGS[r], n = r * COLUMNS + column;
  const out = s + benchShift(column, bench) + (hash(n) - 0.5) * rough;
  const at = plot((column / COLUMNS) * 4, out);
  const y = lerp(back, front, smoothstep(at.oz, 0.1, 0.85)) + (hash(n + 0.5) - 0.5) * 2 * rough;
  return { at: new THREE.Vector3(at.x, y, at.z), s: out };
}

class Terrain {
  private readonly grid = RINGS.map((_, r) => Array.from({ length: COLUMNS }, (_, c) => terrainPoint(r, c)));

  /** The ground at quarry coordinates. */
  ground(u: number, s: number): THREE.Vector3 {
    const column = ((((u % 4) + 4) % 4) / 4) * COLUMNS, c = Math.floor(column), { x, z } = plot(u, s);
    return new THREE.Vector3(x, lerp(this.height(c, s), this.height((c + 1) % COLUMNS, s), column - c), z);
  }

  private height(c: number, s: number) {
    const next = clamp(this.grid.findIndex((row) => row[c].s > s), 1, RINGS.length - 1);
    const a = this.grid[next - 1][c], b = this.grid[next][c];
    return lerp(a.at.y, b.at.y, clamp((s - a.s) / (b.s - a.s), 0, 1));
  }

  mesh(material: THREE.Material) {
    const batch = new Batch();
    for (let r = 0; r < RINGS.length - 1; r++)
      for (let c = 0; c < COLUMNS; c++) {
        const d = (c + 1) % COLUMNS, a = this.grid[r][c].at, b = this.grid[r][d].at, e = this.grid[r + 1][c].at, f = this.grid[r + 1][d].at;
        const n = (r * COLUMNS + c) * 2;
        batch.triangle([a, b, e], groundColor([a, b, e], r, n));
        batch.triangle([b, f, e], groundColor([b, f, e], r, n + 1));
      }
    const mesh = batch.mesh('terrain', material);
    mesh.receiveShadow = true;
    return mesh;
  }
}

const MOSS = new THREE.Color('#28362a'), DIRT = new THREE.Color('#302f27'), ROCK = new THREE.Color('#46443c'), SEAM = new THREE.Color('#33383a');

function groundColor([a, b, c]: readonly THREE.Vector3[], r: number, n: number) {
  const steep = 1 - Math.abs(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize().y);
  const color = steep > 0.3
    ? ROCK.clone().lerp(SEAM, hash(Math.floor((a.y + b.y + c.y) / 1.8) + 40))
    : MOSS.clone().lerp(DIRT, r < 5 ? 0.35 + hash(n) * 0.6 : hash(n) * 0.5);
  const underSlab = r < 3 ? 0.4 + r * 0.17 : 1;
  return color.multiplyScalar((0.82 + hash(n + 0.25) * 0.36) * underSlab);
}

// ---------------------------------------------------------------- placing

/** The flat part of every bench, [from, to, share of the props]. The first ones fill the default view. */
const BENCHES = [[3.6, 7, 0.3], [10, 12.2, 0.3], [15.6, 17.8, 0.18], [21.8, 25, 0.12], [29.5, 34.5, 0.1]] as const;

class Site {
  readonly dice: Dice;
  private readonly taken: { x: number; z: number; r: number }[] = [];
  constructor(readonly terrain: Terrain, seed: number) { this.dice = new Dice(seed); }

  claim(p: THREE.Vector3, r: number) { this.taken.push({ x: p.x, z: p.z, r }); }

  private free(p: THREE.Vector3, r: number) { return this.taken.every((t) => Math.hypot(t.x - p.x, t.z - p.z) > t.r + r); }

  private somewhere(): THREE.Vector3 {
    let roll = this.dice.next();
    const [from, to] = BENCHES.find(([, , share]) => (roll -= share) < 0) ?? BENCHES[0];
    return this.terrain.ground(this.dice.range(0, 4), this.dice.range(from, to));
  }

  /** Calls `place` at `count` free spots on the benches; `room` is the height allowed there. */
  scatter(count: number, radius: number, minRoom: number, place: (p: THREE.Vector3, room: number) => void) {
    for (let done = 0, tries = 0; done < count && tries < count * 12; tries++) {
      const p = this.somewhere(), room = ceilingAt(p.x, p.z) - p.y;
      if (room < minRoom || !this.free(p, radius)) continue;
      this.claim(p, radius);
      place(p, room);
      done++;
    }
  }

  /** A frame standing on the ground whose z axis points at the board. */
  frame(u: number, s: number, claim: number, turn = 0) {
    const p = this.terrain.ground(u, s), { ox, oz } = plot(u, s);
    this.claim(p, claim);
    return pose(p, new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-ox, -oz) + turn));
  }
}

const ONE = new THREE.Vector3(1, 1, 1);
const pose = (p: THREE.Vector3, q = new THREE.Quaternion(), scale = ONE) => new THREE.Matrix4().compose(p, q, scale);
const tilt = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- rocks and plants

function boulder(seed: number, detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.72 + 0.28 * hash(Math.round(v.x * 40) * 3 + Math.round(v.y * 40) * 7 + Math.round(v.z * 40) * 13 + seed));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function addBoulders(site: Site, rocks: Batch) {
  const shapes = [boulder(1, 1), boulder(2, 1), boulder(3, 0), boulder(4, 0)], { dice } = site;
  site.scatter(170, 0.5, 1, (p, room) => {
    const size = Math.min(dice.range(0.3, 1.25), room * 0.6);
    const scale = vec(size * dice.range(0.8, 1.3), size * dice.range(0.55, 0.95), size);
    rocks.add(dice.pick(shapes), pose(p, tilt(0, dice.range(0, 6), 0), scale), { color: dice.pick(['#413f38', '#383a36', '#474238']), foot: 0.5 });
  });
}

function addPines(site: Site, plants: Batch) {
  const { dice } = site, trunk = new THREE.CylinderGeometry(0.06, 0.13, 1, 5, 1, true).translate(0, 0.5, 0);
  const skirt = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
  site.scatter(95, 0.95, 2.6, (p, room) => {
    const height = Math.min(room, dice.range(3, 6.2)), lean = tilt(dice.range(-0.05, 0.05), dice.range(0, 6), dice.range(-0.05, 0.05));
    const tree = pose(vec(p.x, p.y - 0.1, p.z), lean, vec(1, 1, 1).multiplyScalar(height * 0.97)), color = dice.pick(['#1d3327', '#22392a', '#1b2f2a']);
    plants.add(trunk, tree.clone().multiply(pose(vec(0, 0, 0), undefined, vec(0.35, 0.5, 0.35))), { color: '#33271d' });
    for (let i = 0; i < 4; i++) {
      const wide = (0.23 - i * 0.045) * dice.range(0.88, 1.12);
      const layer = pose(vec(0, 0.16 + i * 0.185, 0), tilt(dice.range(-0.08, 0.08), dice.range(0, 6), 0), vec(wide, 0.28, wide));
      plants.add(skirt, tree.clone().multiply(layer), { color, foot: 0.55 });
    }
  });
}

/** Dead, twisted trees: each branch forks into thinner, more crooked ones. */
function addGnarledTrees(site: Site, plants: Batch) {
  const { dice } = site, limb = new THREE.CylinderGeometry(0.62, 1, 1, 5, 1, true).translate(0, 0.5, 0);
  const grow = (from: THREE.Vector3, turn: THREE.Quaternion, length: number, depth: number, top: number) => {
    const end = vec(0, length, 0).applyQuaternion(turn).add(from);
    if (end.y > top) return;
    const thick = length * 0.13;
    plants.add(limb, pose(from, turn, vec(thick, length * 1.04, thick)), { color: '#3a3026', foot: 0.85 });
    if (depth === 0) return;
    for (let i = 0; i < 2 + (depth > 2 ? 0 : 1); i++) {
      const bend = tilt(dice.range(0.35, 0.85), dice.range(0, 6.28), 0);
      grow(end, turn.clone().multiply(bend), length * dice.range(0.55, 0.78), depth - 1, top);
    }
  };
  site.scatter(13, 1.2, 3.4, (p, room) => {
    const from = vec(p.x, p.y - 0.15, p.z);
    grow(from, tilt(dice.range(-0.2, 0.2), dice.range(0, 6), dice.range(-0.2, 0.2)), room * 0.3, 3, p.y + room - 0.2);
  });
}

function addShrubs(site: Site, plants: Batch) {
  const { dice } = site, shape = boulder(9, 0);
  site.scatter(150, 0.25, 0.8, (p) => {
    const size = dice.range(0.25, 0.6);
    plants.add(shape, pose(p, tilt(0, dice.range(0, 6), 0), vec(size, size * 0.7, size)), { color: dice.pick(['#22351f', '#2a3b22', '#1e3228']), foot: 0.45 });
  });
}

// ---------------------------------------------------------------- crystals

const CRYSTAL = new THREE.LatheGeometry([new THREE.Vector2(0.75, 0), new THREE.Vector2(1, 0.7), new THREE.Vector2(0, 1)], 6);

function crystalColor(dice: Dice) {
  const color = new THREE.Color(dice.pick(Object.values(GEM_COLORS)));
  const grey = color.r * 0.21 + color.g * 0.72 + color.b * 0.07;
  return color.lerp(new THREE.Color(grey, grey, grey), 0.18).multiplyScalar(0.24 + 0.26 * (1 - grey));
}

function addCluster(dice: Dice, crystals: Batch, p: THREE.Vector3, height: number) {
  const color = crystalColor(dice), count = 4 + Math.floor(dice.next() * 5);
  for (let i = 0; i < count; i++) {
    const tall = height * (i === 0 ? 1 : dice.range(0.3, 0.72)), lean = i === 0 ? 0.1 : dice.range(0.25, 0.75), wide = tall * dice.range(0.13, 0.19);
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, i * 2.4 + dice.next()).multiply(tilt(lean, 0, 0));
    crystals.add(CRYSTAL, pose(vec(p.x, p.y - 0.12, p.z), turn, vec(wide, tall, wide)), { color, foot: 0.25, jitter: 0.4 });
  }
}

/** Large clusters by hand where the default view sees them; the rest are scattered. */
const VEINS = [[0.06, 10.6], [0.4, 11], [0.71, 10.4], [1.12, 10.2], [1.4, 10.6], [3.12, 10.4], [3.42, 10.8], [3.88, 11.2]] as const;

function addCrystals(site: Site, crystals: Batch, rocks: Batch) {
  const { dice } = site, base = boulder(6, 1);
  const plant = (p: THREE.Vector3, height: number) => {
    rocks.add(base, pose(p, tilt(0, dice.range(0, 6), 0), vec(height * 0.42, height * 0.2, height * 0.42)), { color: '#3a3a36', foot: 0.5 });
    addCluster(dice, crystals, p, height);
  };
  for (const [u, s] of VEINS) {
    const p = site.terrain.ground(u, s);
    site.claim(p, 1.3);
    plant(p, dice.range(2, 2.8));
  }
  site.scatter(42, 0.8, 1.2, (p, room) => plant(p, Math.min(room * 0.9, dice.range(0.9, 2.7))));
}

// ---------------------------------------------------------------- the abandoned works

const PLANK = new THREE.BoxGeometry(1, 1, 1), WOOD = '#4a3826', OLD_WOOD = '#3b3027', IRON = '#2b2c2e', ROPE = '#5a4c36';

/** Draws beams between points of one prop's own frame. */
class Carpenter {
  constructor(readonly batch: Batch, readonly frame: THREE.Matrix4) {}

  beam(from: THREE.Vector3, to: THREE.Vector3, thick: number, color = WOOD, wide = thick) {
    const along = new THREE.Vector3().subVectors(to, from), length = along.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), along.normalize());
    this.shape(PLANK, pose(from.clone().add(to).multiplyScalar(0.5), turn, vec(wide, thick, length)), color);
  }

  shape(geometry: THREE.BufferGeometry, at: THREE.Matrix4, color: string) {
    this.batch.add(geometry, this.frame.clone().multiply(at), { color, foot: 0.9 });
  }
}

/** A derrick with its load still on the hook. The jib points along the wall, never over the board. */
function addCrane(site: Site, works: Batch, crystals: Batch) {
  const frame = site.frame(0.8, 6, 2.6, 1.2), c = new Carpenter(works, frame), tip = vec(3, 4.9, 0);
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
    c.beam(vec(x, -0.4, z), vec(0, 2.7, 0), 0.16, OLD_WOOD);
    c.beam(vec(x, 0.12, z), vec(-z, 0.12, x), 0.16, OLD_WOOD);
  }
  c.beam(vec(0, -0.3, 0), vec(0, 5.4, 0), 0.3);
  c.beam(vec(-1.5, 2.9, 0), tip, 0.2);
  c.beam(vec(0, 5.3, 0), tip, 0.05, ROPE);
  c.beam(vec(0, 5.3, 0), vec(-1.5, 2.9, 0), 0.05, ROPE);
  c.beam(vec(-1.5, 2.9, 0), vec(-0.7, 0.8, 0), 0.05, ROPE);
  c.shape(new THREE.CylinderGeometry(0.3, 0.3, 1, 8), pose(vec(-0.7, 0.8, 0), tilt(Math.PI / 2, 0, 0)), OLD_WOOD);
  c.beam(tip, vec(3, 2.2, 0), 0.05, ROPE);
  c.shape(boulder(12, 1), pose(vec(3, 1.75, 0), undefined, vec(0.6, 0.5, 0.55)), '#3e3d38');
  addCluster(site.dice, crystals, vec(3, 2, 0).applyMatrix4(frame), 0.8);
  site.claim(vec(3, 0, 0).applyMatrix4(frame), 1.2);
}

/** Two storeys of scaffolding against the first wall, with a ladder. */
function addScaffold(site: Site, works: Batch) {
  const c = new Carpenter(works, site.frame(3.82, 6.6, 3)), levels = [2, 3.9];
  for (const x of [-2.6, 0, 2.6]) for (const z of [-0.7, 0.7]) c.beam(vec(x, -0.6, z), vec(x, 4.6, z), 0.15, OLD_WOOD);
  for (const y of levels) {
    for (const z of [-0.7, 0.7]) c.beam(vec(-2.8, y - 0.12, z), vec(2.8, y - 0.12, z), 0.12, OLD_WOOD);
    for (let i = 0; i < 4; i++) {
      const z = -0.6 + i * 0.4, end = 2.9 - site.dice.next() * 0.9;
      c.beam(vec(-end, y, z), vec(end, y, z), 0.07, WOOD, 0.34);
    }
  }
  c.beam(vec(-2.6, 0, 0.78), vec(0, 1.9, 0.78), 0.1);
  c.beam(vec(2.6, 2, 0.78), vec(0, 3.8, 0.78), 0.1);
  for (const x of [1, 1.55]) c.beam(vec(x, -0.2, 1.7), vec(x, 4.5, 0.85), 0.09);
  for (let i = 1; i < 11; i++) c.beam(vec(1, i * 0.41 - 0.2, 1.7 - i * 0.074), vec(1.55, i * 0.41 - 0.2, 1.7 - i * 0.074), 0.06);
}

function addTrack(site: Site, works: Batch) {
  const x = -INNER - 5.6, y = FLOOR + 0.22, c = new Carpenter(works, new THREE.Matrix4()), { dice } = site;
  for (let z = -14; z <= 14; z += 0.85) {
    const skew = dice.range(-0.08, 0.08);
    c.beam(vec(x - 0.8, y - 0.08, z + skew), vec(x + 0.8, y - 0.08, z - skew), 0.16, OLD_WOOD, 0.26);
    site.claim(vec(x, y, z), 0.9);
  }
  for (const side of [-0.5, 0.5]) c.beam(vec(x + side, y + 0.06, -14.4), vec(x + side, y + 0.06, 14.4), 0.1, IRON);
}

function addCart(site: Site, works: Batch, crystals: Batch) {
  const frame = pose(vec(-INNER - 5.6, FLOOR + 0.33, -6)), c = new Carpenter(works, frame), wheel = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10);
  for (const x of [-0.5, 0.5]) for (const z of [-0.6, 0.6]) c.shape(wheel, pose(vec(x, 0.28, z), tilt(0, 0, Math.PI / 2)), IRON);
  c.beam(vec(0, 0.5, -1.05), vec(0, 0.5, 1.05), 0.12, OLD_WOOD, 1);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) c.beam(vec(side * (0.52 + i * 0.08), 0.68 + i * 0.27, -1.1), vec(side * (0.52 + i * 0.08), 0.68 + i * 0.27, 1.1), 0.24, WOOD, 0.08);
    c.beam(vec(-0.6, 0.95, side * 1.08), vec(0.6, 0.95, side * 1.08), 0.8, WOOD, 0.08);
    c.beam(vec(-0.72, 0.8, side * 0.75), vec(0.72, 0.8, side * 0.75), 0.06, IRON);
  }
  c.shape(boulder(14, 1), pose(vec(0, 0.85, 0), undefined, vec(0.6, 0.4, 1)), '#3a3a36');
  for (const z of [-0.6, 0.05, 0.65]) addCluster(site.dice, crystals, vec(0, 1.05, z).applyMatrix4(frame), 0.6);
}

/** Lamp positions; the first three carry a real light. All hang below the board's surface, so they never light it. */
const LANTERNS = [[0.9, 4.4], [3.72, 4.6], [3.3, 3.4], [1.35, 5], [0.2, 10.4], [2.2, 5]] as const;

function addLanterns(site: Site, works: Batch, glass: Batch): THREE.PointLight[] {
  const pane = new THREE.CylinderGeometry(0.13, 0.1, 0.3, 6), cap = new THREE.ConeGeometry(0.22, 0.16, 6);
  const lamps = LANTERNS.map(([u, s]) => {
    const frame = site.frame(u, s, 0.8), c = new Carpenter(works, frame), lamp = vec(0, 1.75, 0.6);
    c.beam(vec(0, -0.4, 0), vec(0, 2.3, 0), 0.13, OLD_WOOD);
    c.beam(vec(0, 2.15, -0.1), vec(0, 2.15, 0.7), 0.09, OLD_WOOD);
    c.beam(vec(0, 1.95, 0.6), vec(0, 2.15, 0.6), 0.03, IRON);
    c.shape(cap, pose(vec(0, 1.97, 0.6)), IRON);
    c.shape(PLANK, pose(vec(0, 1.58, 0.6), undefined, vec(0.26, 0.05, 0.26)), IRON);
    glass.add(pane, frame.clone().multiply(pose(lamp)), { color: '#e0923c', jitter: 0, foot: 0.8 });
    return lamp.setZ(1).applyMatrix4(frame);
  });
  return lamps.slice(0, 3).map((at) => {
    const light = new THREE.PointLight('#ffac58', LAMP_POWER, 11);
    light.position.copy(at);
    return light;
  });
}
const LAMP_POWER = 9;

// ---------------------------------------------------------------- fireflies

const FLIES_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float seed;
  varying float vGlow;
  void main() {
    float t = uTime * (0.25 + seed * 0.3) + seed * 40.0;
    vec4 at = modelViewMatrix * vec4(position + vec3(sin(t), sin(t * 1.7) * 0.5, cos(t * 0.8)) * 0.7, 1.0);
    float blink = 0.5 + 0.5 * sin(uTime * (0.8 + seed) + seed * 90.0);
    vGlow = blink * blink * (1.0 - smoothstep(45.0, 90.0, -at.z));
    gl_Position = projectionMatrix * at;
    gl_PointSize = clamp(230.0 / -at.z, 2.0, 14.0);
  }`;
const FLIES_FRAGMENT = /* glsl */ `
  varying float vGlow;
  void main() {
    float d = 1.0 - min(1.0, length(gl_PointCoord - 0.5) * 2.0);
    gl_FragColor = vec4(vec3(0.62, 0.6, 0.2) * d * d * vGlow, 1.0);
  }`;

function buildFireflies(site: Site) {
  const positions: number[] = [], seeds: number[] = [], { dice, terrain } = site;
  while (seeds.length < 110) {
    const p = terrain.ground(dice.range(0, 4), dice.range(4, 24)), top = ceilingAt(p.x, p.z) - 0.5;
    positions.push(p.x, Math.min(top, p.y + dice.range(0.8, 3.6)), p.z);
    seeds.push(dice.next());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } }, vertexShader: FLIES_VERTEX, fragmentShader: FLIES_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, material);
  points.name = 'fireflies';
  return { points, clock: material.uniforms.uTime };
}

// ---------------------------------------------------------------- assembly

/** Crystals glow in their own vertex colour, which the standard material cannot do by itself. */
function crystalMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#ffffff' });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
  };
  return material;
}

/** The overgrown quarry round the board. It leaves the board area empty and never hides it from the camera. */
export function buildScenery(): { root: THREE.Group; update(time: number, dt: number): void } {
  const terrain = new Terrain(), site = new Site(terrain, 7);
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), glow = crystalMaterial();
  const rocks = new Batch(), plants = new Batch(), works = new Batch(), crystals = new Batch(), glass = new Batch();

  addTrack(site, works);
  addCart(site, works, crystals);
  addCrane(site, works, crystals);
  addScaffold(site, works);
  const lights = addLanterns(site, works, glass);
  addCrystals(site, crystals, rocks);
  addGnarledTrees(site, plants);
  addPines(site, plants);
  addBoulders(site, rocks);
  addShrubs(site, plants);
  const flies = buildFireflies(site);

  const root = new THREE.Group();
  root.name = 'scenery';
  root.add(
    terrain.mesh(matte), rocks.mesh('rocks', matte), plants.mesh('plants', matte), works.mesh('works', matte),
    crystals.mesh('crystals', glow), glass.mesh('lanterns', new THREE.MeshBasicMaterial({ vertexColors: true })), flies.points, ...lights,
  );
  return {
    root,
    update(time) {
      flies.clock.value = time;
      glow.emissiveIntensity = 0.55 + Math.sin(time * 0.7) * 0.12;
      for (let i = 0; i < lights.length; i++) lights[i].intensity = LAMP_POWER * (0.9 + 0.07 * Math.sin(time * 7 + i * 2) + 0.05 * Math.sin(time * 17.3 + i));
    },
  };
}
