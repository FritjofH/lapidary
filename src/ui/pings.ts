import type { PingKind, Spot } from '../net/messages';
import { h } from './dom';
import './pings.css';

export const PING_TEXT: Record<PingKind, string> = { build: 'Build here', open: 'Leave this open', keep: 'Keep this gem', look: 'Look here' };
/** Seconds that a ping stays, and pixels between it and the edge of the screen when its place is out of sight. */
const LASTS = 4, EDGE = { x: 80, y: 60 };

const within = (v: number, edge: number, size: number) => Math.min(size - edge, Math.max(edge, v));

/** What players just said about places on the board. */
export class Pings {
  readonly root = h('div', { class: 'pointers', 'aria-live': 'polite' });
  private readonly shown = new Map<number, { el: HTMLElement; at: Spot; left: number }>();

  /** A player has one ping at a time: the latest. */
  show(seat: number, at: Spot, name: string, kind: PingKind) {
    this.shown.get(seat)?.el.remove();
    const el = h('div', { class: `ping seat-${seat}` }, h('i', {}), h('b', {}, `${name}: ${PING_TEXT[kind]}`));
    this.shown.set(seat, { el, at, left: LASTS });
    this.root.append(el);
  }

  update(dt: number, toScreen: (x: number, y: number) => { x: number; y: number }, visible: boolean) {
    this.root.hidden = !visible;
    for (const [seat, p] of this.shown) {
      p.left -= dt;
      const { x, y } = toScreen(...p.at);
      p.el.style.transform = `translate(${within(x, EDGE.x, innerWidth).toFixed(1)}px, ${within(y, EDGE.y, innerHeight).toFixed(1)}px)`;
      if (p.left <= 0) { p.el.remove(); this.shown.delete(seat); }
    }
  }
}
