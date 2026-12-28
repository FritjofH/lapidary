import * as THREE from 'three';
import type { GemType } from '../data/towers';
import { Kit, statue } from './kit';

const { PI, cos, sin } = Math;
const SILVER = '#e3e9f2', GOLD = '#f2b84a', IRON = '#4a4d57', NIGHT = '#26222f', BONE = '#f3ead6', JADE = '#3fae74', LEAF = '#2f8f55', LAVA = '#ff8a2a', WOOD = '#8a5a34';

const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cone = (r: number, h: number, n = 6) => new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0);
const post = (top: number, bottom: number, h: number, n = 8) => new THREE.CylinderGeometry(top, bottom, h, n).translate(0, h / 2, 0);
const ball = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
const hoop = (r: number, thick: number, n = 24) => new THREE.TorusGeometry(r, thick, 6, n);
/** A flat shape cut from a plate, standing up and centred. */
function plate(points: [number, number][], thick: number) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
}
const starPoints = (n: number, outer: number, inner: number) =>
  Array.from({ length: n * 2 }, (_, i): [number, number] => { const r = i % 2 ? inner : outer, a = (i / (n * 2)) * PI * 2 + PI / 2; return [cos(a) * r, sin(a) * r]; });

/** What a figure adds: `still` stands on the plinth, whose top is y = 0. `spin` turns round its own middle at the returned height. */
export type Figure = (still: Kit, spin: Kit) => number;

function sword(kit: Kit, [x, y, z]: number[], blade: string, grip: string) {
  kit.metal(box(0.07, 0.62, 0.025), blade, { at: [x, y + 0.42, z] }).metal(cone(0.045, 0.1, 4), blade, { at: [x, y + 0.73, z], size: [1, 1, 0.4] })
    .metal(box(0.24, 0.05, 0.06), GOLD, { at: [x, y + 0.1, z] }).solid(post(0.025, 0.025, 0.18, 6), grip, { at: [x, y - 0.09, z] }).metal(ball(0.045, 0), GOLD, { at: [x, y - 0.1, z] });
}

const STOUT = 1.45;
function knight(kit: Kit, armor: string, cloth: string, gem: GemType) {
  const man = statue('KnightCharacter', 'Idle_swordRight', 1.15, { Armor: armor, Boots: IRON, Skin: armor });
  if (!man) kit.metal(post(0.2, 0.3, 1, 8), armor);
  for (const { geometry, color } of man?.parts ?? []) kit.metal(geometry, color, { size: [STOUT, 1, STOUT] });
  const [hx, hy, hz] = man ? [man.head.x * STOUT, man.head.y + 0.08, man.head.z * STOUT] : [0, 1.05, 0];
  kit.metal(new THREE.CylinderGeometry(0.15, 0.17, 0.26, 8), armor, { at: [hx, hy, hz] }).metal(cone(0.155, 0.13, 8), armor, { at: [hx, hy + 0.13, hz] })
    .solid(box(0.04, 0.035, 0.2), '#120e14', { at: [hx + 0.15, hy + 0.03, hz] }).solid(box(0.26, 0.2, 0.05), cloth, { at: [hx - 0.1, hy + 0.24, hz], turn: [0, 0, 0.35] })
    .solid(plate([[-0.2, 0.3], [0.2, 0.3], [0.27, -0.42], [-0.27, -0.42]], 0.03), cloth, { at: [hx - 0.26, hy - 0.46, hz], turn: [0, PI / 2, 0] });
  sword(kit, man ? [man.hand.x * STOUT + 0.04, man.hand.y, man.hand.z * STOUT + 0.05] : [0.3, 0.6, 0.3], SILVER, WOOD);
  // A shield on the other arm carries the gem.
  kit.metal(plate([[-0.21, 0.23], [0.21, 0.23], [0.21, -0.04], [0, -0.3], [-0.21, -0.04]], 0.05), cloth, { at: [0.2, 0.56, -0.28], turn: [0, PI / 2 + 0.35, 0] })
    .gem(gem, { at: [0.25, 0.58, -0.3], size: 0.28 });
}

function barrels(kit: Kit, spots: [number, number, number][]) {
  for (const [x, y, z] of spots) {
    kit.model('Barrel', 0.44, { Wood: '#4b5a2a', Steel: '#c9d23a' }, { at: [x, y, z] })
      .glow(post(0.13, 0.13, 0.03, 10), '#c8ff4a', { at: [x, y + 0.5, z] }).glow(hoop(0.21, 0.025, 12).rotateX(PI / 2), '#9be82a', { at: [x, y + 0.27, z] });
  }
}

function crystals(kit: Kit, type: GemType, sizes: number[], tint?: string) {
  sizes.forEach((size, i) => {
    const a = i * 2.4, lean = i === 0 ? 0 : 0.42, r = i === 0 ? 0 : 0.2;
    kit.gem('P', { at: [cos(a) * r, size * 0.42, sin(a) * r], turn: [sin(a) * lean, i, -cos(a) * lean], size: [size * 0.8, size, size * 0.8] }, tint ?? undefined);
    if (type !== 'P' && i % 2 === 1) kit.gem(type, { at: [cos(a) * 0.34, 0.1, sin(a) * 0.34], size: 0.25 });
  });
}

/** A knobbly green mineral with pale bands. */
function malachite(kit: Kit, lumps: [number, number, number, number][]) {
  for (const [x, y, z, r] of lumps) {
    kit.crystal(ball(r, 2), 'G', { at: [x, y, z] }, '#12a866').solid(hoop(r * 0.93, 0.018, 20), '#a8f0c4', { at: [x, y + r * 0.35, z], turn: [PI / 2, 0, 0] })
      .solid(hoop(r * 0.7, 0.018, 16), '#a8f0c4', { at: [x, y + r * 0.72, z], turn: [PI / 2, 0, 0] });
  }
}

/** An upright jade ring, as old Chinese carvers made them. */
const disc = (kit: Kit, r: number, y: number, color: string, turn = 0) =>
  kit.crystal(new THREE.TorusGeometry(r, r * 0.34, 6, 20).scale(1, 1, 0.5), 'G', { at: [0, y, 0], turn: [0, turn, 0] }, color);

function pagoda(kit: Kit, floors: number) {
  for (let i = 0; i < floors; i++) {
    const w = 0.34 - i * 0.07, y = i * 0.34;
    kit.solid(post(w * 0.72, w * 0.8, 0.22, 4), BONE, { at: [0, y, 0], turn: [0, PI / 4, 0] }).crystal(cone(w * 1.55, 0.2, 4), 'G', { at: [0, y + 0.2, 0], turn: [0, PI / 4, 0] }, JADE)
      .metal(hoop(w * 1.05, 0.018, 4).rotateZ(PI / 4).rotateX(PI / 2), GOLD, { at: [0, y + 0.21, 0], size: 1.35 });
  }
}

function obelisk(kit: Kit, type: GemType, height: number, [color, tip]: string[]) {
  kit.crystal(post(0.17, 0.27, height, 4), type, { turn: [0, PI / 4, 0] }, color).metal(post(0.2, 0.2, 0.05, 4), GOLD, { at: [0, height, 0], turn: [0, PI / 4, 0] })
    .crystal(cone(0.18, 0.24, 4), type, { at: [0, height + 0.05, 0], turn: [0, PI / 4, 0] }, tip);
}

/** Rows of petals round a middle; later rows open wider. */
function flower(kit: Kit, rows: [count: number, lean: number, length: number][], type: GemType, tint?: string) {
  const petal = new THREE.OctahedronGeometry(0.5).scale(0.34, 1, 0.12).translate(0, 0.5, 0);
  rows.forEach(([count, lean, length], row) => kit.ring(count, (a) => {
    kit.crystal(petal.clone().rotateX(lean).translate(0, 0, 0.06), type, { turn: [0, a + row * 0.4, 0], size: length }, tint);
  }));
}

function rays(kit: Kit, count: number, r: number, color: string) {
  kit.ring(count, (a, i) => kit.metal(cone(0.06, i % 2 ? 0.2 : 0.34, 4), color, { at: [cos(a) * r, sin(a) * r, 0], turn: [0, 0, a - PI / 2] }));
}

function volcano(kit: Kit, grand: boolean) {
  const h = grand ? 0.95 : 0.72;
  kit.solid(new THREE.CylinderGeometry(0.17, 0.56, h, 9).translate(0, h / 2, 0), '#5a4038').glow(post(0.15, 0.15, 0.03, 9), '#ffd050', { at: [0, h, 0] });
  kit.ring(5, (a, i) => {
    const tall = 0.5 + (i % 2) * 0.3;
    kit.glow(box(0.06, h * tall, 0.05), LAVA, { at: [cos(a) * (0.2 + 0.38 * tall * 0.5), h * (1 - tall / 2), sin(a) * (0.2 + 0.38 * tall * 0.5)], turn: [sin(a) * -0.42, 0, cos(a) * 0.42] });
  });
  return h;
}

function golem(kit: Kit) {
  const stone = '#7c8272';
  kit.solid(ball(0.36, 0), stone, { at: [0, 0.72, 0], size: [0.85, 1, 1.15] }).solid(ball(0.17, 0), '#939985', { at: [0.1, 1.18, 0] });
  for (const side of [-1, 1]) {
    kit.solid(ball(0.17, 0), stone, { at: [0, 0.18, side * 0.2], size: [1, 1.25, 1] }).solid(ball(0.18, 0), '#939985', { at: [0.02, 0.92, side * 0.46] })
      .solid(ball(0.15, 0), stone, { at: [0.12, 0.58, side * 0.54], size: [1, 1.4, 1] }).glow(ball(0.032, 0), '#7dffb0', { at: [0.25, 1.21, side * 0.06] })
      .solid(ball(0.12, 0), LEAF, { at: [-0.04, 1.06, side * 0.4], size: [1.2, 0.5, 1.2] });
  }
  kit.gem('G', { at: [0.27, 0.76, 0], size: 0.5 });
}

function coral(kit: Kit, color: string) {
  const branch = (x: number, y: number, z: number, lean: number, turn: number, len: number, depth: number) => {
    const dir = new THREE.Vector3(sin(lean) * cos(turn), cos(lean), sin(lean) * sin(turn)), end = dir.clone().multiplyScalar(len).add(new THREE.Vector3(x, y, z));
    const q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    kit.solid(post(0.035 + depth * 0.012, 0.045 + depth * 0.018, len, 6), color, { at: [x, y, z], turn: [q.x, q.y, q.z] }).solid(ball(0.05 + depth * 0.008), '#ffb09a', { at: [end.x, end.y, end.z] });
    if (depth > 0) for (const t of [0, 2.1, 4.2]) branch(end.x, end.y, end.z, 0.62, turn + t + depth, len * 0.72, depth - 1);
  };
  branch(0, 0, 0, 0, 0, 0.42, 2);
}

/** Two bowls, the upper one tipped back. Each is closed by a pale inside, so that it looks right from every side. */
function shell(kit: Kit) {
  const bowl = new THREE.SphereGeometry(0.5, 12, 5, 0, PI * 2, 0, PI / 2).scale(1, 0.4, 1), inside = new THREE.CircleGeometry(0.47, 12).rotateX(PI / 2);
  for (const { at, turn } of [{ at: [0, 0.22, 0], turn: [0, 0, PI] }, { at: [-0.4, 0.62, 0], turn: [0, 0, 1.15] }] as const) {
    const place = { at: [...at] as [number, number, number], turn: [...turn] as [number, number, number] };
    kit.solid(bowl, '#e08ba2', place).solid(inside, '#ffeef0', place).metal(hoop(0.48, 0.03, 12).rotateX(PI / 2), GOLD, place);
  }
}

function shards(kit: Kit, type: GemType, tint: string, count: number) {
  const spike = new THREE.ConeGeometry(0.15, 1, 4).translate(0, 0.5, 0);
  kit.ring(count, (a, i) => kit.crystal(spike, type, { at: [cos(a) * 0.2, 0, sin(a) * 0.2], turn: [sin(a) * 0.45, i, -cos(a) * 0.45], size: 0.65 + (i % 3) * 0.2 }, tint)).crystal(spike, type, { size: [1.3, 1.25, 1.3] }, tint);
}

const PINK = '#ff8ecb', CLAW = () => new THREE.TorusGeometry(0.34, 0.035, 5, 8, PI * 0.6).rotateZ(-PI * 0.3).translate(0.1, 0.4, 0);
const claws = (kit: Kit, color: string, count = 4) => kit.ring(count, (a) => kit.metal(CLAW(), color, { turn: [0, a, 0] }));

export const FIGURES: Record<string, Figure> = {
  silver: (s, t) => { claws(s, SILVER); t.gem('D', { size: 0.95 }).metal(hoop(0.56, 0.03), SILVER, { turn: [PI / 2, 0, 0] }); return 0.56; },
  silverKnight: (s) => { knight(s, SILVER, '#b8293d', 'B'); return 0.9; },
  pinkDiamond: (s, t) => { s.metal(hoop(0.34, 0.06), GOLD, { at: [0, 0.36, 0] }); t.gem('D', { size: 0.8 }, PINK); return 0.98; },
  hugePinkDiamond: (s, t) => {
    s.metal(hoop(0.42, 0.075), GOLD, { at: [0, 0.44, 0] });
    for (const x of [-1, 1]) s.gem('R', { at: [x * 0.4, 0.62, 0], size: 0.34, turn: [0, 0, x * -0.7] });
    t.gem('D', { size: 1.15 }, PINK);
    return 1.3;
  },
  kohinoor: (s, t) => {
    s.model('Crown', 1, { Gold: GOLD }).solid(post(0.36, 0.4, 0.16, 12), '#7a2a8a');
    t.gem('D', { size: 1.05 }).ring(6, (a) => t.gem('P', { at: [cos(a) * 0.62, -0.25, sin(a) * 0.62], size: 0.16 }));
    return 1.02;
  },

  malachite: (s) => { malachite(s, [[0, 0.28, 0, 0.3], [0.26, 0.17, 0.18, 0.19], [-0.24, 0.16, 0.16, 0.17]]); return 0.6; },
  vividMalachite: (s, t) => {
    malachite(s, [[0, 0.32, 0, 0.34], [0.32, 0.2, 0.14, 0.22], [-0.3, 0.2, 0.16, 0.22], [0.06, 0.18, -0.34, 0.2], [0, 0.72, 0, 0.2]]);
    t.ring(3, (a) => t.gem('Q', { at: [cos(a) * 0.5, 0, sin(a) * 0.5], size: 0.26 }));
    return 0.9;
  },
  uranium238: (s, t) => { barrels(s, [[0, 0, 0]]); t.gem('Y', { size: 0.6 }, '#c8ff3a'); return 0.98; },
  uranium235: (s, t) => { barrels(s, [[0.26, 0, 0], [-0.13, 0, 0.23], [-0.13, 0, -0.23]]); t.gem('Y', { size: 0.72 }, '#c8ff3a'); return 1.05; },
  depletedUranium: (s, t) => {
    barrels(s, [[0.26, 0, 0.24], [-0.26, 0, 0.24], [0.26, 0, -0.24], [-0.26, 0, -0.24], [0, 0.5, 0]]);
    t.gem('Q', { size: 0.8 }).metal(hoop(0.52, 0.03), '#c9d23a', { turn: [PI / 2 + 0.4, 0, 0] }).metal(hoop(0.52, 0.03), '#c9d23a', { turn: [PI / 2 - 0.4, 0, 0] });
    return 1.5;
  },

  starRuby: (s, t) => { s.metal(post(0.05, 0.12, 0.4), IRON); t.model('Star', 1.15, { Gold: '#ffd35a' }, { at: [0, -0.55, 0] }).crystal(ball(0.36, 1), 'R', {}); return 0.92; },
  volcano: (s) => volcano(s, false) + 0.1,
  bloodstone: (s) => { s.solid(ball(0.36, 0), '#3a4a3c', { at: [0, 0.2, 0], size: [1.2, 0.8, 1.2] }); crystals(s, 'R', [0.8, 0.55, 0.5, 0.45], '#d3122e'); return 0.7; },
  antiqueBloodstone: (s, t) => { obelisk(s, 'R', 0.85, ['#8a1024']); s.solid(ball(0.3, 0), '#3a4a3c', { size: [1.5, 0.5, 1.5] }); t.metal(hoop(0.46, 0.035), GOLD, { turn: [PI / 2 + 0.3, 0, 0] }); return 0.85; },
  blackPrince: (s) => { knight(s, NIGHT, '#5b1230', 'R'); s.model('Crown', 0.34, { Gold: GOLD }, { at: [0, 1.2, 0] }); return 1; },

  jade: (s) => { disc(s, 0.32, 0.46, JADE); s.solid(box(0.4, 0.1, 0.22), WOOD, { at: [0, 0.05, 0] }); return 0.5; },
  greyJade: (s, t) => { disc(s, 0.4, 0.56, '#8fa89c'); s.solid(box(0.5, 0.1, 0.26), WOOD, { at: [0, 0.05, 0] }); t.gem('G', { size: 0.42 }); return 0.56; },
  imperialJade: (s, t) => { pagoda(s, 3); t.gem('P', { size: 0.36 }); return 1.24; },
  cullinan: (s, t) => { s.model('Crown2', 1.2, { Gold: GOLD, Red: '#c22745' }).solid(post(0.42, 0.46, 0.18, 12), '#e8e2f4'); t.gem('D', { size: 1.45 }); return 1.35; },
  luckyJade: (s) => {
    s.solid(post(0.035, 0.05, 0.5, 6), LEAF);
    s.ring(4, (a) => [-1, 1].forEach((side) => s.crystal(ball(0.17, 1).scale(1.5, 0.9, 0.5), 'G', { at: [cos(a + PI / 4 + side * 0.24) * 0.28, 0.74 + sin(a + PI / 4 + side * 0.24) * 0.28, 0], turn: [0, 0, a + PI / 4 + side * 0.5] }, '#3fd07c')));
    s.metal(ball(0.07), GOLD, { at: [0, 0.74, 0] });
    return 0.74;
  },

  quartz: (s) => { crystals(s, 'R', [1, 0.7, 0.62, 0.55, 0.5], '#ffe4ec'); return 0.7; },
  lazurite: (s, t) => { obelisk(s, 'B', 0.9, ['#2846c8', '#ffd35a']); t.ring(8, (a, i) => t.metal(ball(0.045, 0), GOLD, { at: [cos(a) * 0.42, (i % 3) * 0.16 - 0.16, sin(a) * 0.42] })); return 0.6; },
  goldenJubilee: (s, t) => { s.metal(post(0.07, 0.2, 0.42), GOLD); t.metal(post(0.44, 0.44, 0.08, 20).translate(0, -0.04, 0).rotateX(PI / 2), GOLD); rays(t, 16, 0.42, '#ffd76a'); t.gem('Y', { size: 1.05 }); return 1.12; },

  gold: (s) => { s.model('Chest_Ingots', 0.95, { Gold: '#ffc93c', Wood: WOOD, DarkMetal: IRON, Metal: IRON }); return 0.6; },
  egyptGold: (s, t) => {
    for (let i = 0; i < 5; i++) s.metal(box(1 - i * 0.18, 0.13, 1 - i * 0.18), i % 2 ? '#e0a53a' : GOLD, { at: [0, 0.065 + i * 0.13, 0] });
    t.gem('P', { size: 0.42 });
    return 0.95;
  },
  darkEmerald: (s, t) => { s.ring(6, (a) => s.metal(cone(0.07, 0.75, 4), NIGHT, { at: [cos(a) * 0.36, 0, sin(a) * 0.36], turn: [sin(a) * -0.22, 0, cos(a) * 0.22] })); t.gem('G', { size: 0.95 }, '#0a8a48'); return 0.62; },
  emeraldGolem: (s) => { golem(s); return 0.8; },
  paraiba: (s, t) => { flower(s, [[8, 1.05, 0.62], [6, 0.6, 0.55]], 'Q'); t.gem('E', { size: 0.42 }, '#b8fff4'); return 0.5; },
  carvedTourmaline: (s, t) => {
    ['#1fa89a', '#37e0c0', '#1f8a6a'].forEach((c, i) => s.crystal(box(0.46 - i * 0.05, 0.28, 0.46 - i * 0.05), 'Q', { at: [0, 0.16 + i * 0.32, 0], turn: [0, i * 0.5, 0] }, c).metal(box(0.5 - i * 0.05, 0.04, 0.5 - i * 0.05), GOLD, { at: [0, 0.32 + i * 0.32, 0], turn: [0, i * 0.5, 0] }));
    t.gem('Q', { size: 0.55 });
    return 1.3;
  },
  starOfAdam: (s, t) => {
    s.metal(post(0.05, 0.16, 0.4), SILVER);
    t.crystal(plate(starPoints(6, 0.68, 0.3), 0.16), 'B', {}).crystal(plate(starPoints(6, 0.68, 0.3), 0.16), 'B', { turn: [0, PI / 2, 0] }).gem('G', { size: 0.62 });
    return 1.06;
  },

  deepSeaPearl: (s, t) => { shell(s); t.gem('E', { size: 0.62 }); return 0.44; },
  catsEye: (s, t) => {
    claws(s, GOLD, 3);
    t.crystal(new THREE.SphereGeometry(0.42, 18, 12), 'Y', {}, '#c8b428');
    t.ring(3, (a) => t.solid(ball(1, 2), '#1a1408', { at: [cos(a) * 0.3, 0, sin(a) * 0.3], turn: [0, -a, 0], size: [0.14, 0.32, 0.07] }));
    return 0.58;
  },
  redCoral: (s) => { coral(s, '#ff4a44'); return 0.9; },
  zumurud: (s, t) => { for (const turn of [0, PI / 2]) s.solid(hoop(0.5, 0.05, 16), LEAF, { at: [0, 0.5, 0], turn: [0, turn, 0] }); s.ring(8, (a) => s.solid(ball(0.1, 0).scale(1, 0.5, 1), '#58c26a', { at: [cos(a) * 0.5, 0.5 + sin(a) * 0.5, 0] })); t.gem('G', { size: 0.95 }).gem('B', { at: [0, 0.6, 0], size: 0.26 }); return 0.55; },
  carmenLucia: (s, t) => { s.solid(post(0.04, 0.06, 0.3, 6), LEAF); flower(s, [[7, 1.15, 0.72], [6, 0.78, 0.7], [5, 0.42, 0.68], [3, 0.15, 0.62]], 'R'); t.gem('E', { size: 0.3 }); return 0.82; },

  yellowSapphire: (s, t) => { s.metal(hoop(0.46, 0.05), GOLD, { at: [0, 0.52, 0] }); t.gem('B', { size: 0.85 }, '#ffd23a'); return 0.52; },
  northernEye: (s, t) => { shards(s, 'Q', '#c4f0ff', 4); t.model('Snowflake1', 1.05, { Snowflake: '#eafcff' }, { at: [0, -0.52, 0], turn: [0, 0, 0] }).gem('B', { size: 0.42 }); return 1.5; },
  starSapphire: (s, t) => { s.metal(post(0.07, 0.24, 0.5), SILVER); rays(t, 12, 0.5, SILVER); t.metal(plate(starPoints(5, 0.62, 0.3), 0.14), '#5b86ff').gem('B', { size: 0.95 }); return 1.2; },

  obsidian: (s) => { shards(s, 'P', '#3a2a5a', 6); return 0.8; },
  agate: (s) => {
    s.solid(hoop(0.53, 0.09, 11), '#7a5a48', { at: [0, 0.62, 0], size: [1, 0.95, 1] });
    ['#f7e6ff', '#37e0e6', '#ffffff', '#ff9ad5', '#7a3a8a'].forEach((c, i) => s.crystal(hoop(0.1 + i * 0.1, 0.055, 20), i % 2 ? 'Q' : 'E', { at: [0, 0.62, 0] }, c));
    return 0.62;
  },
  prismaticHeart: (s, t) => { claws(s, SILVER, 3); t.model('Heart', 0.95, { Red: '#ff3d6e' }, { at: [0, -0.36, 0] }).ring(6, (a, i) => t.gem((['R', 'G', 'B'] as const)[i % 3], { at: [cos(a) * 0.62, 0, sin(a) * 0.62], size: 0.24 })); return 0.95; },
  tidestone: (s, t) => {
    s.ring(5, (a, i) => s.crystal(new THREE.TorusGeometry(0.3, 0.1, 6, 12, PI * 1.1).translate(0.12, 0.2, 0), i % 2 ? 'Q' : 'B', { turn: [0, a, 0] }, i % 2 ? '#7df4ff' : undefined));
    t.gem('G', { size: 0.5 });
    return 0.95;
  },
  burningStone: (s, t) => {
    s.glow(post(0.34, 0.4, 0.08, 9), LAVA);
    t.glow(ball(0.36, 1), LAVA).ring(4, (a) => [-1, 1].forEach((up) => t.solid(ball(0.23, 0), '#43303a', { at: [cos(a + up * 0.4) * 0.23, up * 0.21, sin(a + up * 0.4) * 0.23], turn: [a, up, 0] })))
      .ring(5, (a) => t.solid(ball(0.09, 0), '#43303a', { at: [cos(a) * 0.62, sin(a * 2) * 0.16, sin(a) * 0.62] }));
    return 0.78;
  },
};
