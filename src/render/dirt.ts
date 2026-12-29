import { SIZE, type Point } from '../data/balance';
import { POND } from '../sim/board';

/** Texels per cell. */
export const FINE = 8;
export const MASK_SIZE = SIZE * FINE;

/** Calls `run` for every texel within `reach` of `(x, y)`, all in cells. */
function eachNear(x: number, y: number, reach: number, run: (i: number, distance: number) => void) {
  const cx = (x + 0.5) * FINE, cy = (y + 0.5) * FINE, r = reach * FINE;
  const clamp = (v: number) => Math.min(MASK_SIZE - 1, Math.max(0, v));
  for (let py = clamp(Math.floor(cy - r)); py <= clamp(Math.ceil(cy + r)); py++)
    for (let px = clamp(Math.floor(cx - r)); px <= clamp(Math.ceil(cx + r)); px++) run(py * MASK_SIZE + px, Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / FINE);
}

/** Raises every texel near `(x, y)`, in cells, to at least the value of a soft round brush. */
function dab(mask: Float32Array, x: number, y: number, radius: number, soft: number) {
  eachNear(x, y, radius + soft, (i, d) => { mask[i] = Math.max(mask[i], Math.min(1, Math.max(0, (radius + soft - d) / soft))); });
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

/** How deep water stands. Neighbouring cells add up, so that they flow into one pond with a smooth edge. The shore is at 0.25. */
export function pondMask(cells: readonly number[]): Float32Array {
  const mask = new Float32Array(MASK_SIZE * MASK_SIZE), reach = 1.25;
  cells.forEach((c, i) => {
    if (c === POND) eachNear(i % SIZE, Math.floor(i / SIZE), reach, (at, d) => { mask[at] = Math.min(1, mask[at] + Math.max(0, 1 - (d / reach) ** 2) ** 2 * 0.5); });
  });
  return mask;
}

/** Soft shade at the foot of everything that stands on the board. */
export function shadeMask(cells: readonly number[]): Float32Array {
  const mask = new Float32Array(MASK_SIZE * MASK_SIZE);
  cells.forEach((c, i) => { if (c !== 0 && c !== POND) dab(mask, i % SIZE, Math.floor(i / SIZE), 0.3, 0.5); });
  return mask;
}
