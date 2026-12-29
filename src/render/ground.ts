import * as THREE from 'three';
import { SIZE, type Point } from '../data/balance';
import { art } from './assets';
import { NOISE_PERIOD, noisePixels, readNoise } from './noise';
import { dirtMask, MASK_SIZE, pondMask, shadeMask } from './dirt';

const HALF = SIZE / 2, WORLD = 200, BROAD_SIZE = 1024;
const linear = (hex: string) => new THREE.Color(hex);

/** Ground height: flat on the board, then hills that never rise high enough to hide it. */
export function groundHeight(x: number, z: number): number {
  const out = Math.hypot(Math.max(0, Math.abs(x) - HALF - 0.8), Math.max(0, Math.abs(z) - HALF - 0.8));
  const swell = Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.4) + 0.5 * Math.sin(x * 0.23 - z * 0.19);
  const rise = z > HALF ? 0.02 : 0.11;
  return Math.min(1, out / 9) * swell * 0.9 + out * rise;
}

const PARS = /* glsl */ `
varying vec3 vGround;
uniform sampler2D uMask, uGrass, uDirt, uGrassN, uDirtN;
uniform vec3 uSun, uMid, uDeep, uDry, uClay, uEarth, uCursor, uWater, uShallow;
uniform sampler2D uNoise, uBroad;
float noise2(vec2 p) { return texture2D(uNoise, p / ${NOISE_PERIOD.toFixed(1)}).r; }
float gDirt, gWater;`;

/** Broad strokes of colour first, then the photo's light and dark on top: that is what reads as painted. */
const COLOR = /* glsl */ `
{
  vec2 p = vGround.xz;
  vec2 slow = texture2D(uBroad, p / ${WORLD.toFixed(1)} + 0.5).rg;
  float broad = slow.r;
  float stroke = noise2(p * vec2(1.6, 2.3) + broad * 4.0);
  // Two sizes of the same photo: the small one is crisp up close, the large one from above.
  float far = texture2D(uGrass, p.yx * 0.047).r;
  float blades = texture2D(uGrass, p * 0.21).r * 0.5 + far * 0.5;
  broad += (far - 0.5) * 0.5;
  vec3 grass = mix(uDeep, uMid, smoothstep(0.2, 0.55, broad + (stroke - 0.5) * 0.3));
  grass = mix(grass, uSun, smoothstep(0.5, 0.85, broad + (stroke - 0.5) * 0.35));
  grass = mix(grass, uDry, smoothstep(0.72, 0.95, slow.g) * 0.45);
  grass *= 0.52 + blades * 1.25;
  vec2 cell = (p + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)};
  vec2 inside = step(vec2(0.0), cell) * step(cell, vec2(1.0));
  vec4 mask = texture2D(uMask, cell) * inside.x * inside.y;
  float edge = mask.r + (blades - 0.5) * 0.45 + (stroke - 0.5) * 0.3;
  gDirt = smoothstep(0.42, 0.62, edge) * step(0.02, mask.r);
  grass *= 1.0 - 0.3 * smoothstep(0.1, 0.42, edge) * step(0.02, mask.r);
  // Most of the ground is grass, so soil is worked out only where it shows. Inside a branch the slopes have to be given.
  vec2 dx = dFdx(p), dy = dFdy(p);
  if (gDirt > 0.0) {
    float soil = textureGrad(uDirt, p * 0.17, dx * 0.17, dy * 0.17).r * 0.5 + textureGrad(uDirt, p.yx * 0.06, dx.yx * 0.06, dy.yx * 0.06).r * 0.5;
    vec3 dirt = mix(uEarth, uClay, smoothstep(0.25, 0.75, soil * 0.6 + stroke * 0.4)) * (0.5 + soil * 0.95);
    grass = mix(grass, dirt, gDirt);
  }
  // Ponds: a wet edge, then water that is darker where it is deep.
  float water = mask.b + (stroke - 0.5) * 0.08 * step(0.02, mask.b);
  gWater = smoothstep(0.24, 0.28, water);
  grass = mix(grass, uEarth * 0.55, smoothstep(0.12, 0.24, water) * step(0.02, mask.b));
  grass = mix(grass, mix(uShallow, uWater, smoothstep(0.26, 0.8, mask.b)) * (0.85 + stroke * 0.3), gWater);
  diffuseColor.rgb = grass * (1.0 - 0.5 * mask.g);
  // The grid is only there while building, around the cursor.
  vec2 line = abs(fract(p + 0.5) - 0.5);
  float grid = 1.0 - smoothstep(0.015, 0.045, 0.5 - max(line.x, line.y));
  float near = uCursor.z * (1.0 - smoothstep(2.0, 7.0, distance(p, uCursor.xy))) * inside.x * inside.y;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.75), grid * near * 0.4);
}`;

const NORMAL = /* glsl */ `
{
  vec2 at = vGround.xz, dx = dFdx(at), dy = dFdy(at);
  vec3 bump = texture2D(uGrassN, at * 0.21).xyz;
  if (gDirt > 0.0) bump = mix(bump, textureGrad(uDirtN, at * 0.17, dx * 0.17, dy * 0.17).xyz, gDirt);
  bump = mix(bump * 2.0 - 1.0, vec3(0.0, 0.0, 1.0), gWater);
  normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, -bump.y, 0.0)).xyz * 0.55);
}`;

/** The slow changes of colour, worked out once for the whole ground: red for light and dark, green for dry patches. */
function broadTexture(noise: Uint8Array) {
  const px = new Uint8Array(BROAD_SIZE * BROAD_SIZE * 2);
  for (let i = 0; i < BROAD_SIZE * BROAD_SIZE; i++) {
    const x = (((i % BROAD_SIZE) + 0.5) / BROAD_SIZE - 0.5) * WORLD, y = ((Math.floor(i / BROAD_SIZE) + 0.5) / BROAD_SIZE - 0.5) * WORLD;
    px[i * 2] = readNoise(noise, x * 0.13, y * 0.13) * 0.6 + readNoise(noise, x * 0.37 + 7, y * 0.37 + 7) * 0.4;
    px[i * 2 + 1] = readNoise(noise, x * 0.21 + 31, y * 0.21 + 31);
  }
  const texture = new THREE.DataTexture(px, BROAD_SIZE, BROAD_SIZE, THREE.RGFormat);
  Object.assign(texture, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
  return texture;
}

export class Ground {
  readonly mesh: THREE.Mesh;
  private readonly pixels = new Uint8Array(MASK_SIZE * MASK_SIZE * 4);
  private readonly mask = new THREE.DataTexture(this.pixels, MASK_SIZE, MASK_SIZE);
  private readonly cursor = new THREE.Vector3();
  private dirt: Float32Array = new Float32Array(MASK_SIZE * MASK_SIZE);
  private goal = this.dirt;
  private moving = 0;
  private route: readonly Point[] | null = null;

  constructor() {
    this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(this.geometry(), this.material());
    this.mesh.receiveShadow = true;
    // Drawn after what stands on it, so hidden ground costs nothing.
    this.mesh.renderOrder = 1;
  }

  private geometry() {
    const g = new THREE.PlaneGeometry(WORLD, WORLD, 160, 160).rotateX(-Math.PI / 2), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    return g;
  }

  private material() {
    const grey = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1), map = (name: Parameters<typeof art.map>[0]) => ({ value: art.map(name) ?? grey });
    grey.needsUpdate = true;
    const pixels = noisePixels(), noise = new THREE.DataTexture(pixels, 256, 256, THREE.RedFormat);
    Object.assign(noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
    const uniforms = {
      uNoise: { value: noise }, uBroad: { value: broadTexture(pixels) },
      uMask: { value: this.mask }, uGrass: map('grass'), uDirt: map('dirt'), uGrassN: map('grass-normal'), uDirtN: map('dirt-normal'), uCursor: { value: this.cursor },
      uSun: { value: linear('#8f9f52') }, uMid: { value: linear('#5f8043') }, uDeep: { value: linear('#42663d') }, uDry: { value: linear('#b3a35c') },
      uClay: { value: linear('#c09a6c') }, uEarth: { value: linear('#86653f') },
      uWater: { value: linear('#2f6f7d') }, uShallow: { value: linear('#6fb0a4') },
    };
    const material = new THREE.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`);
    };
    return material;
  }

  setRoute(route: readonly Point[]) {
    if (route === this.route) return;
    const first = this.route === null;
    this.route = route;
    this.goal = dirtMask(route);
    if (first) this.dirt = this.goal.slice();
    this.moving = 1.2;
  }

  setCells(cells: readonly number[]) {
    const shade = shadeMask(cells);
    for (let i = 0; i < shade.length; i++) this.pixels[i * 4 + 1] = shade[i] * 255;
    this.mask.needsUpdate = true;
  }

  setPonds(cells: readonly number[]) {
    const pond = pondMask(cells);
    for (let i = 0; i < pond.length; i++) this.pixels[i * 4 + 2] = pond[i] * 255;
    this.mask.needsUpdate = true;
  }

  /** The grid follows this spot; null fades it out. */
  setCursor(at: THREE.Vector3 | null, dt: number) {
    if (at) this.cursor.set(at.x, at.z, this.cursor.z);
    this.cursor.z = THREE.MathUtils.damp(this.cursor.z, at ? 1 : 0, 8, dt);
  }

  /** Lets old tracks grow over while new ones wear in. */
  update(dt: number) {
    if (this.moving <= 0) return;
    this.moving -= dt;
    const step = this.moving <= 0 ? 1 : 1 - Math.exp(-dt * 5);
    for (let i = 0; i < this.dirt.length; i++) {
      this.dirt[i] += (this.goal[i] - this.dirt[i]) * step;
      this.pixels[i * 4] = this.dirt[i] * 255;
    }
    this.mask.needsUpdate = true;
  }
}
