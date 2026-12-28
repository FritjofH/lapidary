import type { CombatEvent } from '../sim/combat';
import type { View } from '../render/view';
import { h } from './dom';

const MAX = 24;

/** Short-lived numbers over the board, for critical hits and lucky gold. */
export class Floaters {
  readonly root = h('div', { style: 'position:fixed;inset:0;pointer-events:none;overflow:hidden', 'aria-hidden': 'true' });

  show(e: CombatEvent, view: View) {
    if (this.root.childElementCount >= MAX) return;
    if (e.type === 'hit' && e.crit) this.add(view.toScreen(e.x, e.y), String(Math.round(e.damage)), '#ffd98a');
    if (e.type === 'death' && e.lucky) this.add(view.toScreen(e.creep.x, e.creep.y), `+${e.gold} gold`, '#ffc94d');
  }

  private add(at: { x: number; y: number }, text: string, color: string) {
    const el = h('span', { style: `position:absolute;left:${at.x}px;top:${at.y}px;color:${color};font:400 20px var(--display);text-shadow:0 1px 3px #000` }, text);
    this.root.append(el);
    const rise = el.animate([{ transform: 'translate(-50%,-20px)', opacity: 1 }, { transform: 'translate(-50%,-64px)', opacity: 0 }], { duration: 850, easing: 'ease-out' });
    rise.onfinish = () => el.remove();
  }
}
