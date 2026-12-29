import * as THREE from 'three';
import { isRare, type SlateKind } from '../data/slates';
import type { Slate } from '../sim/state';
import { toWorld } from './board';
import type { Glows } from './glow';
import { Kit } from './kit';

export const SLATE_COLORS: Record<SlateKind, string> = {
  frost: '#8fe6ff', venom: '#8dff3a', hold: '#c58cff', rust: '#ffc21f', gale: '#eafff6', ember: '#ff4a1c',
  might: '#ff2f66', eagle: '#ff9a3c', hex: '#8a5cff', serpent: '#18e0a8', warden: '#5a92ff', crown: '#ffe9a8',
};

type Line = [x1: number, z1: number, x2: number, z2: number];
const { PI, cos, sin } = Math;
const TOP = 0.09;

const spokes = (count: number, from: number, to: number): Line[] =>
  Array.from({ length: count }, (_, i) => { const a = (i / count) * PI * 2; return [cos(a) * from, sin(a) * from, cos(a) * to, sin(a) * to]; });
/** Points joined into a line; `arc` and `swirl` make them. */
const joined = (points: [number, number][]): Line[] => points.slice(1).map(([x, z], i) => [points[i][0], points[i][1], x, z]);
const arc = (r: number, from: number, to: number, x = 0, z = 0): Line[] =>
  joined(Array.from({ length: 9 }, (_, i) => { const a = from + ((to - from) * i) / 8; return [x + cos(a) * r, z + sin(a) * r]; }));
const swirl = (turn: number): Line[] =>
  joined(Array.from({ length: 9 }, (_, i) => { const a = turn + i * 0.36, r = 0.04 + i * 0.032; return [cos(a) * r, sin(a) * r]; }));

const mirrored = (lines: Line[]): Line[] => [...lines, ...lines.map(([a, b, c, d]): Line => [-a, b, -c, d])];

/** One sign per slate, drawn in lines on the stone. */
const RUNES: Record<SlateKind, Line[]> = {
  frost: [...spokes(6, 0, 0.32), ...spokes(6, 0, 1).flatMap(([, , x, z]): Line[] => [-0.5, 0.5].map((t) => [x * 0.2, z * 0.2, x * 0.2 + (x * cos(t) - z * sin(t)) * 0.11, z * 0.2 + (x * sin(t) + z * cos(t)) * 0.11]))],
  venom: [...arc(0.17, 0, PI * 2, 0, 0.1), [-0.17, 0.08, 0, -0.32], [0.17, 0.08, 0, -0.32], [-0.06, 0.1, 0.06, 0.1]],
  hold: [...joined([[-0.27, -0.27], [0.27, -0.27], [0.27, 0.27], [-0.27, 0.27], [-0.27, -0.27]]), [-0.27, -0.27, 0.27, 0.27], [0.27, -0.27, -0.27, 0.27]],
  rust: [...joined([[-0.3, -0.24], [-0.1, 0.02], [0.04, -0.2], [0.3, 0.1]]), ...joined([[-0.3, 0.06], [-0.1, 0.28], [0.06, 0.06], [0.24, 0.3]])],
  gale: [0, 1, 2].flatMap((i) => swirl((i / 3) * PI * 2)),
  // A sword, an eye, a star, a snake, a shield and a crown.
  might: [...mirrored([...joined([[0, -0.34], [0.07, -0.22], [0.07, 0.1]]), [0, 0.12, 0.2, 0.12]]), [0, 0.12, 0, 0.33], [-0.05, 0.33, 0.05, 0.33]],
  eagle: [...arc(0.36, 0.5, PI - 0.5, 0, -0.19), ...arc(0.36, -0.5, 0.5 - PI, 0, 0.19), ...arc(0.09, 0, PI * 2)],
  hex: joined([0, 2, 4, 1, 3, 0].map((i) => [sin((i / 5) * PI * 2) * 0.33, -cos((i / 5) * PI * 2) * 0.33])),
  serpent: [...joined([[0.12, -0.24], [-0.12, -0.24], [-0.17, -0.1], [0.14, 0.04], [0.17, 0.18], [0.02, 0.27], [-0.18, 0.22]]), [0.12, -0.24, 0.27, -0.32], [0.12, -0.24, 0.27, -0.16]],
  warden: [...mirrored(joined([[0, -0.3], [0.25, -0.22], [0.23, 0.08], [0, 0.32]])), [0, -0.18, 0, 0.18], [-0.13, -0.06, 0.13, -0.06]],
  crown: [...mirrored(joined([[0, -0.28], [0.12, 0], [0.31, -0.2], [0.26, 0.2]])), [-0.26, 0.2, 0.26, 0.2], [-0.24, 0.29, 0.24, 0.29]],
  ember: [...joined([[0, -0.33], [0.2, -0.02], [0.17, 0.2], [0, 0.31], [-0.17, 0.2], [-0.2, -0.02], [0, -0.33]]), ...joined([[-0.08, 0.17], [0, -0.04], [0.08, 0.17]])],
};

const slab = (r: number, tall: number) => new THREE.CylinderGeometry(r * 0.95, r, tall, 4).rotateY(PI / 4).translate(0, tall / 2, 0);

const studs = (kit: Kit, count: number, far: number, size: number, color: string, turn = 0) =>
  kit.ring(count, (a) => kit.solid(new THREE.OctahedronGeometry(size), color, { at: [cos(a + turn) * far, 0.08, sin(a + turn) * far], size: [1, 0.5, 1] }));

/** The rare slates: a golden frame round dark violet stone, with a star of gold behind the sign and gems on all sides. */
function carveRare(kit: Kit, kind: SlateKind, power: number) {
  kit.solid(slab(0.67, 0.07), '#ffc84a').solid(slab(0.6, 0.08), '#5a3a10').solid(slab(0.56, TOP), '#2a1f3d');
  kit.ring(4, (a) => kit.solid(new THREE.BoxGeometry(0.58, 0.012, 0.025), '#8a6530', { at: [cos(a + PI / 4) * 0.27, TOP, sin(a + PI / 4) * 0.27], turn: [0, PI / 4 - a, 0] }));
  studs(kit, 4, 0.59, 0.075, SLATE_COLORS[kind], PI / 4);
  if (power >= 8) studs(kit, 4, 0.43, 0.05, '#fff1c2');
}

function carveCommon(kit: Kit, kind: SlateKind, power: number) {
  const rim = power >= 8 ? '#ffc84a' : power >= 5 ? '#c98a4a' : '#8a9090';
  kit.solid(slab(0.67, 0.07), rim).solid(slab(0.57, TOP), '#3a3f45');
  if (power >= 8) studs(kit, 4, 0.59, 0.06, SLATE_COLORS[kind], PI / 4);
}

function carve(kit: Kit, kind: SlateKind, power: number) {
  (isRare(kind) ? carveRare : carveCommon)(kit, kind, power);
  for (const [x1, z1, x2, z2] of RUNES[kind]) {
    const long = Math.hypot(x2 - x1, z2 - z1) + 0.03;
    kit.solid(new THREE.BoxGeometry(long, 0.02, 0.055), SLATE_COLORS[kind], { at: [(x1 + x2) / 2, TOP + 0.006, (z1 + z2) / 2], turn: [0, -Math.atan2(z2 - z1, x2 - x1), 0] });
  }
}

const RIMS = [2, 5, 8];
const made = new Map<string, THREE.Group>();

/** A slate's model. All slates of one kind and rim share their shape, which is a single draw call. */
export function buildSlate(kind: SlateKind, power: number): THREE.Group {
  const rim = RIMS.filter((r) => power >= r).at(-1) ?? RIMS[0], key = kind + rim;
  let model = made.get(key);
  if (!model) {
    const kit = new Kit();
    carve(kit, kind, rim);
    made.set(key, (model = kit.build()));
    // Too flat for a shadow worth drawing.
    model.traverse((o) => { o.castShadow = false; });
  }
  return model.clone();
}

/** The slates that lie on the path. */
export class SlateView {
  private readonly models = new Map<number, THREE.Group>();
  private readonly colors = new Map(Object.entries(SLATE_COLORS).map(([kind, color]) => [kind, new THREE.Color(color)]));

  constructor(private readonly scene: THREE.Scene, private readonly glows: Glows) {}

  clear() {
    for (const model of this.models.values()) this.scene.remove(model);
    this.models.clear();
  }

  update(slates: readonly Slate[], time: number) {
    const live = new Set(slates.map((s) => s.id));
    for (const [id, model] of this.models) if (!live.has(id)) { this.scene.remove(model); this.models.delete(id); }
    for (const s of slates) this.draw(s, time);
  }

  private draw({ id, x, y, kind, power }: Slate, time: number) {
    let model = this.models.get(id);
    if (!model) {
      this.models.set(id, (model = buildSlate(kind, power)));
      this.scene.add(model);
    }
    model.position.copy(toWorld(x, y));
    // On the ground: the stone covers the middle and light spills out round it.
    this.glows.pour(model.position.x, model.position.z, Math.min(3.2, 2.3 + power * 0.06), this.colors.get(kind)!, 0.45 + sin(time * 2 + id) * 0.1);
  }
}
