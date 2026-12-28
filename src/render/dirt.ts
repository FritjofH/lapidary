import { SIZE, type Point } from '../data/balance';

/** Texels per cell. */
export const FINE = 8;
export const MASK_SIZE = SIZE * FINE;

/** Raises every texel near `(x, y)`, in cells, to at least the value of a soft round brush. */
function dab(mask: Float32Array, x: number, y: number, radius: number, soft: number) {
  const cx = (x + 0.5) * FINE, cy = (y + 0.5) * FINE, reach = (radius + soft) * FINE;
  const clamp = (v: number) => Math.min(MASK_SIZE - 1, Math.max(0, v));
  for (let py = clamp(Math.floor(cy - reach)); py <= clamp(Math.ceil(cy + reach)); py++)
    for (let px = clamp(Math.floor(cx - reach)); px <= clamp(Math.ceil(cx + reach)); px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / FINE, v = Math.min(1, Math.max(0, (radius + soft - d) / soft)), i = py * MASK_SIZE + px;
      if (v > mask[i]) mask[i] = v;
    }
}

/** Where feet have worn the grass away: 1 on the walk, fading out half a cell beside it. */
export function dirtMask(route: readonly Point[]): Float32Array {
  const mask = new Float32Array(MASK_SIZE * MASK_SIZE);
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[i + 1] ?? a;
    for (const t of [0, 0.33, 0.67]) dab(mask, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0.24, 0.42);
  }
  return mask;
}

/** Soft shade at the foot of everything that stands on the board. */
export function shadeMask(cells: readonly number[]): Float32Array {
  const mask = new Float32Array(MASK_SIZE * MASK_SIZE);
  cells.forEach((c, i) => { if (c !== 0) dab(mask, i % SIZE, Math.floor(i / SIZE), 0.3, 0.5); });
  return mask;
}
