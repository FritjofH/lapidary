import * as THREE from 'three';
import { SIZE, WAYPOINTS } from '../data/balance';
import { brass } from './gemMeshes';

export const MID = (SIZE - 1) / 2;
export const toWorld = (x: number, y: number, height = 0) => new THREE.Vector3(x - MID, height, y - MID);

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

const PX = 56;

/** Mossy flagstones, one per cell, so players can read the grid without grid lines. */
function groundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE * PX;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#161c18';
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const n = hash(y * SIZE + x + 1), light = 17 + n * 3.5 + ((x + y) % 2) * 1.8;
      g.fillStyle = `hsl(${118 + n * 34} ${8 + n * 6}% ${light}%)`;
      g.beginPath();
      g.roundRect(x * PX + 1.5, y * PX + 1.5, PX - 3, PX - 3, 7);
      g.fill();
    }
  for (let i = 0; i < 9000; i++) {
    const x = hash(i + 0.3) * canvas.width, y = hash(i + 0.7) * canvas.height, r = 1 + hash(i) * 4;
    g.fillStyle = hash(i * 3.1) > 0.5 ? '#6f9a5a1c' : '#0a120d2a';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function numeral(text: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1b2420';
  g.beginPath();
  g.arc(64, 64, 62, 0, 7);
  g.fill();
  g.fillStyle = '#f0c878';
  g.font = '66px Marcellus, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.44, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6 }));
  mesh.position.y = 0.03;
  return mesh;
}

function checkpoint(text: string) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 6, 32).rotateX(Math.PI / 2).translate(0, 0.04, 0), brass), numeral(text));
  return group;
}

const rock = new THREE.MeshStandardMaterial({ color: '#a59f8f', roughness: 0.95, flatShading: true });
const dark = new THREE.MeshBasicMaterial({ color: '#050807' });

/** A burrow the creeps crawl out of. */
function burrow() {
  const group = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const angle = Math.PI * (0.5 + (i / 8) * 1.5), size = 0.42 + hash(i + 5) * 0.3;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(size), rock);
    stone.position.set(Math.cos(angle) * 1.25, 0.2, Math.sin(angle) * -1.25);
    stone.rotation.set(i, i * 2, 0);
    stone.castShadow = true;
    group.add(stone);
  }
  group.add(new THREE.Mesh(new THREE.CircleGeometry(0.95, 24).rotateX(-Math.PI / 2).translate(0, 0.02, 0), dark));
  return group;
}

/** The vault to defend: four pillars around a treasure. */
function vault() {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  add(new THREE.CylinderGeometry(1.55, 1.7, 0.14, 8), rock, 0, 0.07, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    add(new THREE.CylinderGeometry(0.17, 0.22, 1.9, 6), rock, x, 1, z);
    add(new THREE.BoxGeometry(0.5, 0.14, 0.5), brass, x, 2, z);
  }
  add(new THREE.ConeGeometry(1.75, 0.95, 4).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ color: '#2d5b52', roughness: 0.55, metalness: 0.3, flatShading: true }), 0, 2.55, 0);
  const light = new THREE.PointLight('#ffc566', 9, 7);
  light.position.set(0, 1.2, 0);
  group.add(light);
  const hoard = add(new THREE.OctahedronGeometry(0.42), new THREE.MeshStandardMaterial({ color: '#ffd68a', emissive: '#ffb040', emissiveIntensity: 1.4 }), 0, 1, 0);
  hoard.name = 'hoard';
  return group;
}

export function buildBoard(): THREE.Group {
  const board = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95 }));
  ground.receiveShadow = true;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 1.2, 1.4, SIZE + 1.2).translate(0, -0.72, 0), new THREE.MeshStandardMaterial({ color: '#5b5a50', roughness: 1 }));
  board.add(ground, slab);
  WAYPOINTS.forEach((w, i) => {
    const model = i === 0 ? burrow() : i === WAYPOINTS.length - 1 ? vault() : checkpoint(['I', 'II', 'III', 'IV', 'V'][i - 1]);
    model.position.copy(toWorld(w.x, w.y));
    board.add(model);
  });
  return board;
}

/** A rough boulder; per-cell turns and sizes hide that all stones share it. */
export function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 1), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.multiplyScalar(0.86 + 0.24 * hash(Math.round(v.x * 50) * 3 + Math.round(v.y * 50) * 7 + Math.round(v.z * 50) * 13));
    v.y = Math.max(-0.3, v.y * 0.82);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.translate(0, 0.3, 0);
  g.computeVertexNormals();
  return g;
}

export function placeStone(at: THREE.Object3D, x: number, y: number) {
  const n = hash(y * SIZE + x + 9);
  at.position.copy(toWorld(x, y));
  at.rotation.set(0, Math.floor(n * 6) * (Math.PI / 3) + n, 0);
  at.scale.set(1 + n * 0.12, 0.8 + hash(x * 31 + y) * 0.45, 1 + n * 0.12);
  at.updateMatrix();
}
