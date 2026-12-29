import type { Player, Spot } from '../net/messages';
import { h } from './dom';
import './pointers.css';

/** How much of the way a pointer goes in a second, so that it glides from one report to the next. */
const GLIDE = 12;
type ToScreen = (x: number, y: number) => { x: number; y: number };

const arrow = () => {
  const box = h('i', {});
  box.innerHTML = '<svg viewBox="0 0 24 27" width="22" height="25"><path d="M2 2v20l5.5-4.6L11 25l4.4-2-3.4-7.2 7-.8z" fill="currentColor" stroke="#1a1008" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  return box;
};

/** Where the others point, with their names and colours. */
export class Pointers {
  readonly root = h('div', { class: 'pointers', 'aria-hidden': 'true' });
  private readonly shown = new Map<number, { el: HTMLElement; to: Spot; now: Spot }>();

  hear(seat: number, at: Spot | null, name: string) {
    const known = this.shown.get(seat);
    if (!at) { known?.el.remove(); this.shown.delete(seat); return; }
    if (known) { known.to = at; return; }
    const el = h('div', { class: `seat-${seat}` }, arrow(), h('b', {}, name));
    this.shown.set(seat, { el, to: at, now: at });
    this.root.append(el);
  }

  /** Takes away those of players who are not here. */
  keep(players: readonly Player[]) { for (const p of players) if (!p.here) this.hear(p.seat, null, p.name); }

  update(dt: number, toScreen: ToScreen, visible: boolean) {
    this.root.hidden = !visible;
    const part = 1 - Math.exp(-GLIDE * dt);
    for (const p of this.shown.values()) {
      p.now = [p.now[0] + (p.to[0] - p.now[0]) * part, p.now[1] + (p.to[1] - p.now[1]) * part];
      const { x, y } = toScreen(...p.now);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }
}
