import * as THREE from 'three';

type Vec = [number, number, number];
/** A piece that grows on a bone, in the model's own units: the beast is about 31 long. */
interface Growth { bone: string; shape: THREE.BufferGeometry; shift: Vec; turn: Vec; size: Vec; color: THREE.Color }

export type VaultbreakerCoat = 'shell' | 'scales' | 'hide';

const bright = (color: string, strength = 1) => new THREE.Color(color).multiplyScalar(strength);
const spike = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0), stump = new THREE.CylinderGeometry(0.55, 1, 1, 5).translate(0, 0.5, 0);
const plate = new THREE.IcosahedronGeometry(1, 1);

/** Along the spine from the neck to the tail: the bone, how far above it the back is, and how large things grow there. */
const SPINE: [bone: string, up: number, size: number][] = [
  ['Neck', 1.2, 0.6], ['Shoulders', 1.6, 0.85], ['Torso', 2.4, 1.1], ['Hips', 2.4, 1.15], ['Back', 2.2, 0.95], ['Tail1', 1.7, 0.8], ['Tail2', 1.3, 0.62], ['Tail3', 1, 0.45], ['Tail4', 0.6, 0.3],
];
/** The bones of the back and tail lie off centre by this much. */
const OFF_CENTRE = -1.52;
const middle = (bone: string) => (/^(Back|Tail)/.test(bone) ? OFF_CENTRE : 0);
const alongSpine = (make: (bone: string, at: Vec, size: number, i: number) => Growth[]) =>
  SPINE.flatMap(([bone, up, size], i) => make(bone, [middle(bone), up, 0], size, i));

const crystals = (color: THREE.Color, shape: THREE.BufferGeometry, tall: number) => alongSpine((bone, [x, y, z], size, i) => [-1, 1].map((side) => ({
  bone, shape, color: color.clone().multiplyScalar(side === (i % 2 ? 1 : -1) ? 1 : 0.7), shift: [x + side * 0.9 * size, y - 1, z], turn: [-0.45, 0, -side * 0.55],
  size: [size * 1.15, tall * size * (side === (i % 2 ? 1 : -1) ? 1 : 0.65), size * 1.15],
})));
const horns = (color: THREE.Color): Growth[] => [-1, 1].map((side) => ({ bone: 'Head', shape: spike, color, shift: [side * 1.3, 1.2, 0], turn: [-0.9, 0, -side * 0.5], size: [0.7, 4.6, 0.7] }));

const STEEL = bright('#7fa3c8'), AMBER = bright('#ffcf4a'), VIOLET = bright('#b05cff', 1.6), MOLTEN = bright('#ff6a1a', 2.2);

/** What it wears: plates like a crab, then fins like a viper, then bare hide with molten stumps where the crystals broke off. */
const COATS: Record<VaultbreakerCoat, { paint: Record<string, string>; growths: Growth[] }> = {
  shell: {
    paint: { Green: '#3f5a78', LightGreen: '#5f7f9e', LightYellow: '#c8d4e0', Black: '#141a22', Red: '#d49cff' },
    growths: [
      ...crystals(VIOLET, spike, 6.4), ...horns(STEEL),
      ...alongSpine((bone, [x, y, z], size) => [-1, 1].map((side) => ({ bone, shape: plate, color: STEEL, shift: [x + side * 1.7 * size, y - 1.5, z], turn: [0, 0, -side * 0.7], size: [2.5 * size, 0.9 * size, 2.5 * size] }))),
    ],
  },
  scales: {
    paint: { Green: '#b8741a', LightGreen: '#e0a83a', LightYellow: '#fff0b8', Black: '#2a1420', Red: '#d49cff' },
    growths: [
      ...crystals(VIOLET, spike, 4.2), ...horns(AMBER),
      ...alongSpine((bone, [x, y, z], size) => [{ bone, shape: spike, color: AMBER, shift: [x, y - 0.8, z], turn: [-0.75, 0, 0], size: [0.3 * size, 5.4 * size, 1.9 * size] }]),
    ],
  },
  hide: {
    paint: { Green: '#5a1c1c', LightGreen: '#7e2a22', LightYellow: '#c26a4a', Black: '#120808', Red: '#ffb03a' },
    growths: [...crystals(MOLTEN, stump, 1.9), ...horns(bright('#2a1414'))],
  },
};

export const paintOf = (coat: VaultbreakerCoat) => COATS[coat].paint;

/** Adds what grows on a coat to the beast's skeleton, so that it moves along. Returns a function that takes it off again. */
export function dress(root: THREE.Object3D, coat: VaultbreakerCoat): () => void {
  root.updateMatrixWorld(true);
  const grown = COATS[coat].growths.flatMap(({ bone, shape, shift, turn, size, color }) => {
    let on: THREE.Object3D | undefined;
    // Names that several models share get a number at the end.
    root.traverse((o) => { if (o.name.replace(/_\d+$/, '') === bone) on ??= o; });
    if (!on) return [];
    const mesh = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ color }));
    mesh.position.copy(on.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(...shift));
    mesh.rotation.set(...turn);
    mesh.scale.set(...size);
    mesh.updateMatrixWorld();
    on.attach(mesh);
    return [mesh];
  });
  return () => { for (const mesh of grown) mesh.removeFromParent(); };
}
