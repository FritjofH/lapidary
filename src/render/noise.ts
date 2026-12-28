/** A fixed "random" number from 0 to 1 for looks only, so the scene is the same every time. */
export const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Lattice points along one side of the noise texture, which repeats after that many units. */
export const NOISE_PERIOD = 32;

/** Smooth random blobs as pixels. Reading them is far cheaper than working them out for every pixel on screen. */
export function noisePixels(size = 256): Uint8Array<ArrayBuffer> {
  const px = new Uint8Array(size * size), ease = (t: number) => t * t * (3 - 2 * t);
  const point = (x: number, y: number) => hash((y % NOISE_PERIOD) * NOISE_PERIOD + (x % NOISE_PERIOD) + 0.5);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  for (let i = 0; i < px.length; i++) {
    const u = ((i % size) / size) * NOISE_PERIOD, v = (Math.floor(i / size) / size) * NOISE_PERIOD, x = Math.floor(u), y = Math.floor(v), s = ease(u - x);
    px[i] = 255 * mix(mix(point(x, y), point(x + 1, y), s), mix(point(x, y + 1), point(x + 1, y + 1), s), ease(v - y));
  }
  return px;
}
