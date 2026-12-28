import * as THREE from 'three';
import type { GemType } from '../data/towers';
import { GEM_COLORS } from './palette';

/** Direction to the sun. The lights in the view use the same. */
export const SUN = new THREE.Vector3(-22, 27, 6).normalize();

const vertexShader = /* glsl */ `
varying vec3 vPos, vNormalIn, vEye, vNormalOut, vToEye;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = position;
  vNormalIn = normal;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  vNormalOut = mat3(modelMatrix) * normal;
  vToEye = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** Bends the view into the stone and bounces it off made-up facets at the back. No second render of the scene is needed. */
const fragmentShader = /* glsl */ `
varying vec3 vPos, vNormalIn, vEye, vNormalOut, vToEye;
uniform vec3 uColor, uSun;
uniform float uSides, uPlay;
float sky(vec3 d) { return 0.12 + 0.75 * smoothstep(-0.35, 0.95, d.y) + 1.5 * pow(max(dot(d, uSun), 0.0), 8.0); }
void main() {
  vec3 n = normalize(vNormalIn), v = normalize(vEye - vPos), bent = refract(-v, n, 0.6);
  vec3 q = vPos + bent * 0.62;
  float seg = 6.2831853 / uSides, turn = (floor(atan(q.z, q.x) / seg) + 0.5) * seg, level = floor(q.y * 4.0 + 0.5) / 4.0;
  vec3 back = normalize(vec3(cos(turn), level * 1.9 - 0.35, sin(turn)));
  float inside = sky(reflect(bent, back)) * (0.7 + 0.6 * fract(sin(turn * 12.9 + level * 78.2) * 43.7));
  vec3 outN = normalize(vNormalOut), toEye = normalize(vToEye), mirror = reflect(-toEye, outN);
  float rim = pow(1.0 - max(dot(outN, toEye), 0.0), 2.5);
  vec3 color = uColor * mix(0.2, 1.7, clamp(inside, 0.0, 1.4)) + uColor * rim * 0.7;
  color += uPlay * uColor * (0.5 + 0.5 * cos(6.2831853 * (inside * 0.8 + dot(mirror, vec3(0.6, 0.8, 0.3)) + vec3(0.0, 0.33, 0.67))) - 0.35);
  color += vec3(1.0, 0.97, 0.9) * (0.28 * rim * smoothstep(-0.2, 0.8, mirror.y) + 1.1 * pow(max(dot(mirror, uSun), 0.0), 40.0));
  color += vec3(1.0) * 0.75 * smoothstep(1.0, 1.6, inside);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SIDES: Record<GemType, number> = { B: 12, D: 16, E: 5, G: 8, P: 6, Q: 9, R: 10, Y: 8 };
/** How much rainbow plays inside. */
const PLAY: Partial<Record<GemType, number>> = { D: 0.35, E: 0.75 };

const materials = new Map<string, THREE.ShaderMaterial>();
/** The crystal look of a gem type, in its own colour or another. */
export function gemMaterial(type: GemType, tint: string = GEM_COLORS[type]) {
  const key = type + tint;
  let m = materials.get(key);
  if (!m) {
    const uniforms = { uColor: { value: new THREE.Color(tint) }, uSun: { value: SUN }, uSides: { value: SIDES[type] }, uPlay: { value: PLAY[type] ?? 0 } };
    materials.set(key, (m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms })));
  }
  return m;
}
