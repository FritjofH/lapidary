import { ARMOR_NAMES, FINAL_COATS, type ArmorType } from '../data/armor';
import { CASTLE_HP } from '../data/balance';
import { PACKS } from '../data/raids';
import { GILDED, isWild, KIND_INFO, type Wave } from '../data/waves';
import { changeSettings, settings } from '../settings';
import { armorFactor } from '../sim/combat';
import type { Game } from '../sim/game';
import { raidsFor } from '../sim/raids';
import { extraIn, waveIn } from '../sim/relics';
import type { GameState } from '../sim/state';
import { packName } from './raidPanel';
import { players } from '../sim/seats';
import { armour, mark } from './creepInfo';
import { h } from './dom';
import { num, percent, plural, short as fmt } from './format';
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

export interface Coming { n: number; wave: Wave; then: Wave | null }

/** The waves after this one, and the fight that follows a wave at once. */
export const comingUp = (s: GameState): Coming[] =>
  Array.from({ length: AHEAD }, (_, i) => s.wave + 1 + i).map((n) => ({ n, wave: waveIn(s, n, players(s)), then: extraIn(s, n, players(s)) }));

const extraName = ({ kind }: Wave) => (kind === 'test' ? 'a test' : KIND_INFO[kind].name);
const wildMark = ({ kind }: Wave, size: number) => isWild(kind) && mark(kind, size);

const comingRow = ({ n, wave, then }: Coming) => h('li', {},
  h('span', { class: 'dim' }, n), wildMark(wave, 14), h('b', {}, waveName(wave)),
  h('span', { class: 'dim' }, coatsOf(wave).map((c) => ARMOR_NAMES[c]).join(', '), then && `, then ${extraName(then)}`));

/** What the last boss wears right now, or all of its coats while it is not here. */
function coatsNow(game: Game, wave: Wave): readonly ArmorType[] {
  const boss = game.state.phase === 'wave' ? game.combat?.creeps.find((c) => c.kind === 'final' && !c.gone) : undefined;
  return boss ? [boss.coat] : coatsOf(wave);
}

const coatLabel = (i: number, coats: readonly ArmorType[]) => (coats.length > 1 ? `Coat ${i + 1} of ${coats.length}` : 'Armour type');

/** Creatures that others send along with the next wave. */
function attackers(s: GameState): string {
  const count = raidsFor(s).reduce((sum, r) => sum + PACKS[r.pack].count, 0);
  return count > 0 ? ` + ${count}` : '';
}

/** How far a wave has come, in a few words. */
export function waveProgress({ testing, extra, wave, combat, state }: Game): string {
  if (testing) return `${fmt(combat!.testScore)} of ${fmt(wave.hp)} damage`;
  if (extra) return `${fmt(combat!.creeps[0]?.hp ?? wave.hp)} of ${fmt(wave.hp)} HP`;
  return state.phase === 'wave' ? `${combat?.remaining ?? 0} of ${combat?.size ?? wave.count} left` : `${wave.count} × ${fmt(wave.hp)} HP${attackers(state)}`;
}

/** Changes whenever the panel has to be drawn again. */
const lookOf = ({ state: s, wave }: Game, coats: readonly ArmorType[], packs: readonly string[]) => [s.seed, s.wave, s.difficulty, wave.kind, ...coats, ...packs, ...(s.expedition?.relics ?? [])].join();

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
    const { wave } = game, coats = coatsNow(game, wave), packs = s.phase === 'wave' ? [] : raidsFor(s).map((r) => r.pack);
    const key = lookOf(game, coats, packs);
    if (key === this.drawn) return;
    this.drawn = key;
    this.root.replaceChildren(...(game.testing ? this.aboutTest(wave) : this.about(wave, coats)), ...packs.map((pack) => h('p', { class: 'bad' }, `An attack brings ${packName(pack)}.`)), ...this.ahead(s));
  }

  private about(w: Wave, coats: readonly ArmorType[]) {
    return [
      h('h3', {}, wildMark(w, 18), waveName(w)),
      h('p', {}, KIND_INFO[w.kind].hint),
      w.gilded ? h('p', { class: 'gilt' }, `Gilded: ${percent(GILDED.hp - 1)} more health and ${GILDED.bounty} times the gold.`) : '',
      h('dl', {}, ...facts(w).map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value, f.note && h('small', {}, ` ${f.note}`))))),
      ...coats.map((c, i) => armour(c, coatLabel(i, coats))),
    ];
  }

  private aboutTest(w: Wave) {
    return [h('h3', {}, KIND_INFO.test.name), h('p', {}, KIND_INFO.test.hint), h('p', {}, `It has ${num(w.hp)} health and ${num(w.armor)} armour. ${ARMOR_NAMES.stone} treats all attack types alike.`)];
  }

  private ahead(s: GameState) {
    return [
      h('h4', {}, `Next ${plural(AHEAD, 'wave', 'waves')}`), h('ul', { class: 'ahead' }, ...comingUp(s).map(comingRow)),
      h('button', { onclick: this.openBestiary }, 'Open the bestiary'),
    ];
  }
}
