import * as THREE from 'three';
import { SIZE, WAYPOINTS } from '../data/balance';
import { art } from './assets';
import { brass } from './gemMeshes';
import { hash } from './noise';

export const MID = (SIZE - 1) / 2;
export const toWorld = (x: number, y: number, height = 0) => new THREE.Vector3(x - MID, height, y - MID);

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
  mesh.position.y = 0.15;
  return mesh;
}

const plain = new THREE.MeshStandardMaterial({ color: '#a59f8f', roughness: 0.95, flatShading: true });

/** A model, or a plain block of about its size when it did not load. */
function model(name: string, width: number, height: number): THREE.Group {
  const group = new THREE.Group();
  const parts = art.fitted(name, width) ?? [{ geometry: new THREE.CylinderGeometry(width * 0.4, width * 0.5, height, 7).translate(0, height / 2, 0), material: plain }];
  for (const { geometry, material } of parts) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function checkpoint(text: string) {
  const group = new THREE.Group(), paving = model('RockPath_Round_Small_1', 1.7, 0.05);
  group.add(paving, new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 6, 32).rotateX(Math.PI / 2).translate(0, 0.14, 0), brass), numeral(text));
  return group;
}

/** A den the creeps crawl out of. */
function burrow() {
  const group = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const angle = Math.PI * (0.5 + (i / 6) * 1.5), stone = model(`Rock_Medium_${(i % 4) + 1}`, 1.5, 1);
    stone.position.set(Math.cos(angle) * 1.5, -0.1, Math.sin(angle) * -1.5);
    stone.rotation.y = i * 2;
    stone.scale.setScalar(0.8 + hash(i + 5) * 0.6);
    group.add(stone);
  }
  group.add(new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshBasicMaterial({ color: '#120c08' })));
  return group;
}

/** The vault to defend, with the hoard floating over its roof. */
function vault() {
  const group = new THREE.Group(), temple = model('Temple_SecondAge_Level3', 2.6, 2);
  const top = new THREE.Box3().setFromObject(temple).max.y;
  const hoard = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshStandardMaterial({ color: '#ffd68a', emissive: '#ffb040', emissiveIntensity: 0.7 }));
  hoard.position.y = top + 0.6;
  hoard.name = 'hoard';
  const light = new THREE.PointLight('#ffc566', 3, 6);
  light.position.set(0, 1.2, 1.6);
  group.add(temple, hoard, light);
  return group;
}

/** Everything on the board that never moves. */
export function buildBoard(): THREE.Group {
  const board = new THREE.Group();
  WAYPOINTS.forEach((w, i) => {
    const mark = i === 0 ? burrow() : i === WAYPOINTS.length - 1 ? vault() : checkpoint(['I', 'II', 'III', 'IV', 'V'][i - 1]);
    mark.position.copy(toWorld(w.x, w.y));
    board.add(mark);
  });
  return board;
}
