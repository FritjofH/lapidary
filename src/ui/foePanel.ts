import { matchOf } from '../data/armor';
import { BOSS_CONTROL, CASTLE_HP } from '../data/balance';
import { isWild } from '../data/waves';
import { conditionsOf, foeName, type Condition } from '../foe';
import { armorFactor, armorNow, isHuge, magicNow, speedNow, type Creep } from '../sim/combat';
import { armour, mark } from './creepInfo';
import { h } from './dom';
import { num, percent } from './format';
import './foePanel.css';

const fact = (name: string, value: string, usual: string) =>
  h('div', {}, h('dt', {}, name), h('dd', {}, value, value !== usual && h('em', {}, ` from ${usual}`)));

const row = ({ name, effect, left }: Condition) =>
  h('li', {}, h('b', {}, name), h('span', {}, effect), h('small', {}, left === null ? 'while near' : `${left.toFixed(1)} s`));

function blocks(armor: number): string {
  const share = 1 - armorFactor(armor);
  return share < 0 ? `${percent(-share)} more damage` : `${percent(share)} blocked`;
}

/** About one creature: what it has left, and what the towers did to it. */
export class FoePanel {
  readonly root = h('aside', { class: 'info creature panel', 'aria-label': 'Creature', hidden: true });
  private readonly fill = h('i');
  private readonly health = h('span');
  private readonly numbers = h('dl');
  private readonly conditions = h('ul', { class: 'conditions' });
  private shown: Creep | null = null;
  private look = '';
  private drawn = '';

  constructor(private readonly close: () => void) {}

  /** Called every frame; it only touches the page where something changed. */
  update(c: Creep | null) {
    if (this.root.hidden !== (c === null)) this.root.hidden = c === null;
    if (!c) { this.shown = null; return; }
    const look = `${c.kind} ${c.coat}`;
    if (c !== this.shown || look !== this.look) this.draw(c);
    this.shown = c;
    this.look = look;
    this.refresh(c);
  }

  private draw(c: Creep) {
    this.drawn = '';
    this.root.replaceChildren(
      h('div', { class: 'head' }, isWild(c.kind) && mark(c.kind, 26), h('h3', {}, foeName(c)), h('button', { class: 'icon', 'aria-label': 'Deselect', onclick: this.close }, '✕')),
      h('div', { class: 'health' }, this.fill, this.health), this.numbers, this.conditions,
      isHuge(c) ? h('p', {}, `It feels only ${percent(BOSS_CONTROL)} of slows and stuns.`) : '',
      matchOf(c.coat) ? armour(c.coat) : '',
      h('p', {}, c.kind === 'test' ? 'It does no harm.' : `Worth ${num(c.bounty)} gold. ${c.leak >= CASTLE_HP ? 'If it leaks, all is lost.' : `Costs the vault ${c.leak} if it leaks.`}`));
  }

  private refresh(c: Creep) {
    const conditions = conditionsOf(c), hp = Math.max(1, Math.ceil(c.hp));
    const key = JSON.stringify([hp, armorNow(c), magicNow(c), speedNow(c), conditions.map((o) => [o.name, o.effect, o.left?.toFixed(1)])]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.fill.style.width = `${(100 * c.hp) / c.maxHp}%`;
    this.fill.classList.toggle('low', c.hp <= c.maxHp * 0.4);
    this.health.textContent = `${num(hp)} of ${num(c.maxHp)} HP`;
    this.numbers.replaceChildren(
      fact('Speed', speedNow(c).toFixed(1), c.speed.toFixed(1)), fact('Armour', signed(armorNow(c)), signed(c.armor)), fact('Magic resist', percentOf(magicNow(c)), percentOf(c.magic)));
    this.numbers.title = `Physical damage: ${blocks(armorNow(c))}`;
    this.conditions.replaceChildren(...(conditions.length > 0 ? conditions.map(row) : [h('li', { class: 'none' }, 'Nothing slows or weakens it.')]));
  }
}

const signed = (n: number) => num(n).replace('-', '−');
const percentOf = (share: number) => (share < 0 ? `−${percent(-share)}` : percent(share));
