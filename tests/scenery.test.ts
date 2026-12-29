import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Pool } from '../src/render/pool';
import { Thinned } from '../src/render/thinned';

const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, -10);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
camera.updateMatrixWorld();
const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));

it('draws only what is in view, and all of it for shadows', () => {
  const pool = new Pool(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 4, new THREE.Scene());
  const plants = new Thinned(pool);
  for (const x of [-50, 0, 5, 50]) plants.add(at(x));
  const shown = () => Array.from({ length: pool.mesh.count }, (_, i) => { const m = new THREE.Matrix4(); pool.mesh.getMatrixAt(i, m); return m.elements[12]; });
  plants.show(null);
  expect(shown()).toEqual([-50, 0, 5, 50]);
  plants.show(view);
  expect(shown()).toEqual([0, 5]);
  const { version } = pool.mesh.instanceMatrix;
  plants.show(view);
  expect(pool.mesh.instanceMatrix.version).toBe(version);
});

it('keeps a plant whose edge reaches into view', () => {
  const pool = new Pool(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2, new THREE.Scene()), plants = new Thinned(pool), edge = 10 * Math.tan(Math.PI / 6);
  plants.add(at(edge + 0.8));
  plants.add(at(edge + 5));
  plants.show(view);
  expect(pool.mesh.count).toBe(1);
});
