import type { Spot, ToRelay } from './messages';

/** Seconds between two reports. The others see it glide all the same. */
const EVERY = 0.2;
const rounded = (v: number) => Math.round(v * 10) / 10;

/** Tells the others where this player points, and only when that changes. */
export class PointerReporter {
  private wait = 0;
  private told = 'null';

  constructor(private readonly send: (m: ToRelay) => boolean) {}

  update(at: { x: number; y: number } | null, dt: number) {
    this.wait -= dt;
    const spot: Spot | null = at && [rounded(at.x), rounded(at.y)], news = JSON.stringify(spot);
    if (this.wait > 0 || news === this.told) return;
    this.wait = EVERY;
    if (this.send({ t: 'point', at: spot })) this.told = news;
  }
}
