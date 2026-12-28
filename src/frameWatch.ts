const WINDOW = 90;
const SLOW_MS = 1000 / 55;
/** A gap this long is a hidden tab or a hitch, not a slow graphics card. */
const GAP_MS = 200;

/** Calls `onSlow` when a whole window of frames averages below 55 fps. */
export class FrameWatch {
  private sum = 0;
  private count = 0;
  constructor(private readonly onSlow: () => void) {}

  add(ms: number) {
    if (ms > GAP_MS) { this.sum = this.count = 0; return; }
    this.sum += ms;
    if (++this.count < WINDOW) return;
    const slow = this.sum / this.count > SLOW_MS;
    this.sum = this.count = 0;
    if (slow) this.onSlow();
  }
}
