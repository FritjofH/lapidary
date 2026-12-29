import type { Point } from '../data/balance';
import { hypot } from './exact';

export function pathLength(path: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return sum;
}

/** A path that can be sampled by distance walked. */
export class Track {
  readonly length: number;
  private readonly marks: number[] = [0];
  constructor(readonly points: readonly Point[]) {
    for (let i = 1; i < points.length; i++) this.marks.push(this.marks[i - 1] + hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    this.length = this.marks[points.length - 1];
  }
  at(dist: number): Point & { dx: number; dy: number } {
    const d = Math.min(Math.max(dist, 0), this.length);
    let lo = 0, hi = this.marks.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.marks[mid] <= d) lo = mid; else hi = mid;
    }
    const a = this.points[lo], b = this.points[hi], len = this.marks[hi] - this.marks[lo];
    const t = (d - this.marks[lo]) / len;
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx, dy };
  }
}
