import * as THREE from 'three';
import { Pool } from './pool';

/** Soft round lights that add to what is behind them. They stand in for a glow pass over the whole screen. */
export class Glows {
  private readonly pool: Pool;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private facing = new THREE.Quaternion();

  constructor(max: number, scene: THREE.Object3D) {
    this.pool = new Pool(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vAt; varying vec3 vColor; void main() { vAt = uv * 2.0 - 1.0; vColor = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vAt; varying vec3 vColor; void main() { float f = max(0.0, 1.0 - length(vAt)); gl_FragColor = vec4(vColor * f * f, 1.0);\n#include <colorspace_fragment>\n}',
    }), max, scene);
    this.pool.mesh.renderOrder = 4;
    // The shader reads instance colours, so they have to exist before the first glow.
    this.pool.mesh.setColorAt(0, this.color);
  }

  begin(camera: THREE.Camera) { this.facing = camera.quaternion; this.pool.begin(); }
  end() { this.pool.end(); }
  /** A light in the air. */
  add(at: THREE.Vector3, size: number, color: THREE.Color, strength = 1) { this.put(at, size, color, strength, this.facing); }
  /** Light falling on the ground. */
  pour(x: number, z: number, size: number, color: THREE.Color, strength = 1) { this.put(this.spot.set(x, 0.06, z), size, color, strength, this.flat); }

  private readonly spot = new THREE.Vector3();
  private put(at: THREE.Vector3, size: number, color: THREE.Color, strength: number, turn: THREE.Quaternion) {
    this.dummy.position.copy(at);
    this.dummy.quaternion.copy(turn);
    this.dummy.scale.setScalar(size);
    this.dummy.updateMatrix();
    this.pool.add(this.dummy.matrix, this.color.copy(color).multiplyScalar(strength));
  }
}
