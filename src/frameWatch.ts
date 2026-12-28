const WINDOW = 90;
const SLOW_MS = 1000 / 55;
/** A gap this long is a hidden tab or a hitch, not a slow graphics card. */
const GAP_MS = 200;
/** A coarser picture has to make frames at least this much shorter to be worth it. */
const WORTH_IT = 0.93;

/**
 * Calls `onSlow` when a whole window of frames averages below 55 fps. When that did not help, as when
 * the system caps the frame rate to save power, it calls `onUseless` once and then leaves things alone.
 */
export class FrameWatch {
  private sum = 0;
  private count = 0;
  private before: number | null = null;
  private done = false;
  constructor(private readonly onSlow: () => void, private readonly onUseless: () => void) {}

  add(ms: number) {
    if (this.done) return;
    if (ms > GAP_MS) { this.sum = this.count = 0; return; }
    this.sum += ms;
    if (++this.count < WINDOW) return;
    this.judge(this.sum / this.count);
    this.sum = this.count = 0;
  }

  private judge(average: number) {
    if (this.before !== null && average > this.before * WORTH_IT) {
      this.done = true;
      this.onUseless();
      return;
    }
    const slow = average > SLOW_MS;
    this.before = slow ? average : null;
    if (slow) this.onSlow();
  }
}
