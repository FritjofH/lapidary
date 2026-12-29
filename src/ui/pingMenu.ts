import { PING_KINDS, type PingKind } from '../net/messages';
import { h } from './dom';
import { PING_TEXT } from './pings';

const SIZE = { width: 190, height: 192 };
let close: (() => void) | null = null;

/** Asks what to say about a place. Keys 1 to 4 choose, and Escape or a click elsewhere closes it. */
export function openPingMenu(at: { x: number; y: number }, choose: (kind: PingKind) => void) {
  close?.();
  const pick = (kind: PingKind) => { close!(); choose(kind); };
  const buttons = PING_KINDS.map((kind, i) => h('button', { onclick: () => pick(kind) }, PING_TEXT[kind], h('kbd', {}, i + 1)));
  const place = `left:${Math.max(4, Math.min(at.x, innerWidth - SIZE.width - 4))}px;top:${Math.max(4, Math.min(at.y, innerHeight - SIZE.height - 4))}px`;
  const root = h('div', { class: 'ping-menu panel', role: 'group', 'aria-label': 'Tell your team', style: place }, ...buttons);
  const onKey = (e: KeyboardEvent) => {
    const kind = PING_KINDS[Number(e.key) - 1];
    if (!kind && e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    if (kind) pick(kind); else close!();
  };
  const onPress = (e: Event) => { if (!root.contains(e.target as Node)) close!(); };
  close = () => {
    root.remove();
    removeEventListener('keydown', onKey, true);
    removeEventListener('pointerdown', onPress, true);
    close = null;
  };
  addEventListener('keydown', onKey, true);
  addEventListener('pointerdown', onPress, true);
  document.getElementById('ui')!.append(root);
  buttons[0].focus();
}
