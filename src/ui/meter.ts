import './meter.css';
import { SLATES, type SlateKind } from '../data/slates';
import { TOWERS } from '../data/towers';
import { changeSettings, settings } from '../settings';
import type { Game } from '../sim/game';
import type { Tower } from '../sim/state';
import { h, markup } from './dom';
import { short } from './format';
import { towerIcon } from './icons';

export type Scope = 'wave' | 'game';
const TOP = 10, REFRESH_MS = 250;

export interface Standing { tower: Tower; damage: number; share: number }

const nameOf = (kind: string) => TOWERS[kind]?.name ?? SLATES[kind as SlateKind].name;
const damageIn = (t: Tower, scope: Scope) => (scope === 'wave' ? t.waveDamage : t.totalDamage);

/** The towers that did the most damage, best first. `share` is relative to the best one. */
export function standings(towers: readonly Tower[], scope: Scope): Standing[] {
  const top = towers.filter((t) => damageIn(t, scope) > 0).sort((a, b) => damageIn(b, scope) - damageIn(a, scope)).slice(0, TOP);
  return top.map((tower) => ({ tower, damage: damageIn(tower, scope), share: damageIn(tower, scope) / damageIn(top[0], scope) }));
}

const rate = (n: number) => (n < 10 ? n.toFixed(1) : short(n));
/** Damage per second for a wave. A whole game, or a wave from before a reload, has no clock, so it shows the sum. */
export const reading = (damage: number, scope: Scope, seconds: number) =>
  scope === 'wave' && seconds > 0 ? `${rate(damage / seconds)}/s` : short(damage);

/** One line of the list. It is filled again and again, so that a click never lands on a line that was just replaced. */
class Row {
  private id: number | null = null;
  private kind = '';
  private readonly icon = h('span', { class: 'gem' });
  private readonly name = h('span', { class: 'name' });
  private readonly value = h('b');
  private readonly bar = h('i');
  private readonly button: HTMLButtonElement;
  readonly element: HTMLElement;

  constructor(select: (id: number) => void) {
    this.button = h('button', { onclick: () => { if (this.id !== null) select(this.id); } }, this.bar, this.icon, this.name, this.value);
    this.element = h('li', { hidden: true }, this.button);
  }

  fill(standing: Standing | undefined, text: string, selected: number | null) {
    this.element.hidden = !standing;
    if (!standing) return;
    const { tower, share } = standing;
    this.id = tower.id;
    this.value.textContent = text;
    this.bar.style.width = `${share * 100}%`;
    this.button.classList.toggle('on', tower.id === selected);
    if (tower.kind === this.kind) return;
    this.kind = tower.kind;
    this.name.textContent = nameOf(tower.kind);
    this.icon.replaceChildren(markup(towerIcon(tower.kind, 22)));
  }
}

export class Meter {
  readonly root: HTMLElement;
  private scope: Scope = 'wave';
  private drawnAt = -Infinity;
  private readonly rows: Row[];
  private readonly empty = h('p', {}, 'No damage yet.');
  private readonly tabs: [Scope, HTMLButtonElement][];

  constructor(select: (id: number) => void) {
    this.rows = Array.from({ length: TOP }, () => new Row(select));
    const tab = (scope: Scope, label: string): [Scope, HTMLButtonElement] => [scope, h('button', { onclick: () => this.show(scope) }, label)];
    this.tabs = [tab('wave', 'Wave'), tab('game', 'Game')];
    this.root = h('section', { class: 'meter panel', 'aria-label': 'Damage meter' },
      h('header', {}, h('h3', {}, 'Damage'), ...this.tabs.map(([, b]) => b),
        h('button', { class: 'icon', title: 'Hide (T)', 'aria-label': 'Hide the damage meter', onclick: () => changeSettings({ meter: false }) }, '✕')),
      this.empty, h('ol', {}, ...this.rows.map((r) => r.element)));
    this.show('wave');
  }

  private show(scope: Scope) {
    this.scope = scope;
    this.drawnAt = -Infinity;
    for (const [name, button] of this.tabs) button.setAttribute('aria-pressed', String(name === scope));
  }

  /** Called every frame; it draws four times a second. */
  update(game: Game, selected: number | null, now = performance.now()) {
    this.root.hidden = !settings.meter;
    if (this.root.hidden || now - this.drawnAt < REFRESH_MS) return;
    this.drawnAt = now;
    const list = standings([...game.state.towers, ...game.state.slates], this.scope), seconds = game.combat?.seconds ?? 0;
    this.empty.hidden = list.length > 0;
    this.rows.forEach((row, i) => row.fill(list[i], list[i] ? reading(list[i].damage, this.scope, seconds) : '', selected));
  }
}
