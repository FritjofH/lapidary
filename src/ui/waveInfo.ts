import { ARMOR_NAMES, FINAL_COATS, type ArmorType } from '../data/armor';
import { CASTLE_HP, TESTS } from '../data/balance';
import type { Difficulty } from '../data/difficulty';
import { GILDED, KIND_INFO, testWave, waveFor, type Wave } from '../data/waves';
import { changeSettings, settings } from '../settings';
import { armorFactor } from '../sim/combat';
import type { Game } from '../sim/game';
import { armour, mark } from './creepInfo';
import { h } from './dom';
import { num, percent, plural } from './format';
import './waveInfo.css';

const AHEAD = 5;

export const waveName = (w: Wave) => `${w.gilded ? 'Gilded ' : ''}${KIND_INFO[w.kind].name}`;
const coatsOf = (w: Wave): readonly ArmorType[] => (w.kind === 'final' ? FINAL_COATS : [w.coat]);

export interface Fact { name: string; value: string; note?: string }

/** The numbers of a wave, as its difficulty makes them. */
export function facts(w: Wave): Fact[] {
  const blocked = 1 - armorFactor(w.armor);
  return [
    { name: 'Health', value: num(w.hp), note: w.count > 1 ? 'each' : undefined },
    { name: 'Speed', value: w.speed.toFixed(1), note: 'cells/s' },
    { name: 'Armour', value: num(w.armor), note: `blocks ${percent(blocked)}` },
    { name: 'Magic resist', value: percent(w.magic) },
    { name: 'Gold', value: num(w.bounty), note: w.count > 1 ? 'each' : undefined },
    { name: 'If it leaks', value: w.leak >= CASTLE_HP ? 'All is lost' : `−${w.leak} vault` },
  ];
}

export interface Coming { n: number; wave: Wave; test: boolean }

/** The waves after this one. `test` marks those that a damage test follows. */
export const comingUp = (n: number, difficulty: Difficulty): Coming[] =>
  Array.from({ length: AHEAD }, (_, i) => n + 1 + i).map((m) => ({ n: m, wave: waveFor(m, difficulty), test: TESTS.includes(m) }));

const comingRow = ({ n, wave, test }: Coming) => h('li', {},
  h('span', { class: 'dim' }, n), wave.kind !== 'test' && mark(wave.kind, 14), h('b', {}, waveName(wave)),
  h('span', { class: 'dim' }, coatsOf(wave).map((c) => ARMOR_NAMES[c]).join(', '), test && ', then a test'));

/** What the last boss wears right now, or all of its coats while it is not here. */
function coatsNow(game: Game, wave: Wave): readonly ArmorType[] {
  const boss = game.state.phase === 'wave' ? game.combat?.creeps.find((c) => c.kind === 'final' && !c.gone) : undefined;
  return boss ? [boss.coat] : coatsOf(wave);
}

const coatLabel = (i: number, coats: readonly ArmorType[]) => (coats.length > 1 ? `Coat ${i + 1} of ${coats.length}` : 'Armour type');

/** Folds out under the name of the wave. */
export class WaveInfo {
  readonly root = h('aside', { class: 'foe panel', id: 'wave-info', 'aria-label': 'About this wave', hidden: true });
  private toggle: HTMLButtonElement | null = null;
  private drawn = '';

  constructor(private readonly openBestiary: () => void) {}

  /** The part of the top bar that opens the panel. */
  button(...content: HTMLElement[]) {
    this.toggle = h('button', { title: 'More about this wave (O)', 'aria-controls': 'wave-info', onclick: () => changeSettings({ waveInfo: !settings.waveInfo }) }, h('span', {}, ...content), h('i', { 'aria-hidden': 'true' }, '▾'));
    return this.toggle;
  }

  /** Called every frame; it only draws when something changed. */
  update(game: Game) {
    const s = game.state, open = settings.waveInfo;
    this.root.hidden = !open;
    if (this.toggle?.ariaExpanded !== String(open)) this.toggle?.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const wave = game.testing ? testWave(s.wave) : waveFor(s.wave, s.difficulty), coats = coatsNow(game, wave);
    const key = [s.seed, s.wave, s.difficulty, wave.kind, ...coats].join();
    if (key === this.drawn) return;
    this.drawn = key;
    this.root.replaceChildren(...(game.testing ? this.aboutTest() : this.about(wave, coats)), ...this.ahead(s.wave, s.difficulty));
  }

  private about(w: Wave, coats: readonly ArmorType[]) {
    return [
      h('h3', {}, w.kind !== 'test' && mark(w.kind, 18), waveName(w)),
      h('p', {}, KIND_INFO[w.kind].hint),
      w.gilded ? h('p', { class: 'gilt' }, `Gilded: ${percent(GILDED.hp - 1)} more health and ${GILDED.bounty} times the gold.`) : '',
      h('dl', {}, ...facts(w).map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value, f.note && h('small', {}, ` ${f.note}`))))),
      ...coats.map((c, i) => armour(c, coatLabel(i, coats))),
    ];
  }

  private aboutTest() {
    return [h('h3', {}, KIND_INFO.test.name), h('p', {}, KIND_INFO.test.hint), h('p', {}, `${ARMOR_NAMES.stone} armour treats all attack types alike.`)];
  }

  private ahead(n: number, difficulty: Difficulty) {
    return [
      h('h4', {}, `Next ${plural(AHEAD, 'wave', 'waves')}`), h('ul', { class: 'ahead' }, ...comingUp(n, difficulty).map(comingRow)),
      h('button', { onclick: this.openBestiary }, 'Open the bestiary'),
    ];
  }
}
