import { ARMOR_NAMES, ARMOR_OF, ATTACK_NAMES, matchOf } from '../data/armor';
import { CASTLE_HP, DOWNGRADE_COST, GEMS_PER_ROUND, REPAIR_HP, repairCost, WISH_CHANCE, wishCost } from '../data/balance';
import { SLATES, slateCost } from '../data/slates';
import { GEM_NAMES, GEM_TYPES, RECIPES, TOWERS, type GemType } from '../data/towers';
import { KIND_INFO, waveFor, type CreepKind } from '../data/waves';
import type { Laying } from '../preview';
import type { Command } from '../sim/game';
import { progress, recipesFor } from '../sim/recipes';
import { canWish, isBuilding, mergeResult } from '../sim/round';
import { slateOffers } from '../sim/slates';
import type { GameState, Tower } from '../sim/state';
import { describeSlate, describeTower } from './describe';
import { h, markup } from './dom';
import { towerIcon } from './icons';

export interface DockActions {
  send(c: Command): void;
  select(id: number | null): void;
  lay(laying: Laying | null): void;
  wish(): void;
}

const icon = (kind: string, size = 32) => markup(towerIcon(kind, size));

/** A recipe this gem would bring closer when kept, as a line of text. */
function wanted(s: GameState, kind: string): string | null {
  const helped = RECIPES.map((r, i) => ({ out: TOWERS[r.out], in: r.in, ...progress(s, i, false) }))
    .filter((r) => r.missing < r.in.length && r.in.some((k, j) => k === kind && !r.have[j]))
    .sort((a, b) => a.missing - b.missing)[0];
  if (!helped) return null;
  const name = helped.out.secret ? 'a secret tower' : helped.out.name;
  return helped.missing === 1 ? `Last part for ${name}` : `Helps ${name} (${helped.missing - 1} more after this)`;
}

/** What to bring against a creature. */
function armorLine(kind: CreepKind): string {
  const { weak, resists } = matchOf(kind);
  return `${ARMOR_NAMES[ARMOR_OF[kind]]}: weak to ${ATTACK_NAMES[weak!].toLowerCase()}, resists ${ATTACK_NAMES[resists!].toLowerCase()}`;
}

const priced = (label: string, cost: number) => [h('span', {}, label), h('small', { class: 'cost' }, `${cost} gold`)];

export interface Choice { label: string; command: Command; kind?: string; special?: boolean; minor?: boolean; key?: string }

/** What can be done with a gem that was placed this round. */
function freshChoices(s: GameState, t: Tower): Choice[] {
  const merges = ([2, 4] as const).flatMap((count) => {
    const kind = mergeResult(s, t, count);
    return kind ? [{ label: `Merge ${count}: ${TOWERS[kind].name}`, kind, key: 'G', command: { type: 'merge' as const, id: t.id, count } }] : [];
  });
  return [{ label: 'Keep', key: 'K', command: { type: 'keep', id: t.id } }, ...merges];
}

const recipeChoices = (s: GameState, t: Tower): Choice[] => recipesFor(s, t.id).map((recipe) => {
  const kind = RECIPES[recipe].out;
  return { label: `Make ${TOWERS[kind].name}`, kind, special: true, key: 'C', command: { type: 'combine', id: t.id, recipe } };
});

const downgradeChoice = (t: Tower): Choice[] => (TOWERS[t.kind].gem!.quality === 1 ? [] :
  [{ label: `Downgrade · ${DOWNGRADE_COST} gold`, key: 'X', minor: true, command: { type: 'downgrade', id: t.id } }]);

/** What the player can do with a gem of this round, or with a kept gem that completes a recipe. */
export function choices(s: GameState, t: Tower): Choice[] {
  if (t.fresh) return s.phase === 'choose' ? [...freshChoices(s, t), ...recipeChoices(s, t), ...downgradeChoice(t)] : [];
  return isBuilding(s) ? recipeChoices(s, t) : [];
}

/** The bottom of the screen: what to do next. */
export class Dock {
  readonly root = h('div', { class: 'dock' });
  /** True while the row of gems to wish for is open. */
  wishing = false;

  constructor(private readonly on: DockActions) {}

  draw(s: GameState, selected: number | null) {
    const scroll = this.root.querySelector('.hand')?.scrollLeft ?? 0;
    const fresh = s.towers.filter((t) => t.fresh);
    if (s.phase === 'place') {
      this.root.replaceChildren(...this.placePrompt(s, fresh));
    } else if (s.phase === 'choose') {
      this.root.replaceChildren(h('div', { class: 'hand' }, ...fresh.map((t, i) => this.card(s, t, i, t.id === selected))));
      this.root.querySelector('.hand')!.scrollLeft = scroll;
    } else if (s.phase === 'ready') {
      this.root.replaceChildren(...this.readyPrompt(s));
    } else this.root.replaceChildren();
  }

  private placePrompt(s: GameState, fresh: Tower[]) {
    const left = GEMS_PER_ROUND - fresh.length, cost = wishCost(s.wave);
    this.wishing &&= canWish(s);
    return [
      this.wishing && this.wishRow(s, cost),
      h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, left === GEMS_PER_ROUND ? 'Place five gems' : `${left} more to place`),
          h('small', {}, s.wish ? `You wished for ${GEM_NAMES[s.wish]}.` : 'Each one is random. You keep one; the rest turn to stone.')),
        h('div', { class: 'sockets' }, ...Array.from({ length: GEMS_PER_ROUND }, (_, i) => h('span', { class: fresh[i] && 'full' }, fresh[i] && icon(fresh[i].kind, 26)))),
        canWish(s) && h('button', { class: 'buy', disabled: s.gold < cost, 'aria-expanded': String(this.wishing), onclick: () => this.on.wish() }, ...priced('Wish', cost), h('kbd', {}, 'I')),
        this.repairButton(s)),
    ].filter((e) => e !== false);
  }

  private wishRow(s: GameState, cost: number) {
    const share = Math.round((WISH_CHANCE + (1 - WISH_CHANCE) / GEM_TYPES.length) * 100);
    const wish = (gem: GemType) => { this.wishing = false; this.on.send({ type: 'wish', gem }); };
    return h('div', { class: 'prompt panel wishes' },
      h('small', {}, `About ${share}% of this round's gems will be the type you pick.`),
      h('div', {}, ...GEM_TYPES.map((g) => h('button', { title: GEM_NAMES[g], 'aria-label': `Wish for ${GEM_NAMES[g]}`, disabled: s.gold < cost, onclick: () => wish(g) }, icon(`${g}5`, 30)))));
  }

  private repairButton(s: GameState) {
    const cost = repairCost(s.repairs);
    return s.castle < CASTLE_HP && h('button', { class: 'buy', disabled: s.gold < cost, title: 'Repair the vault', onclick: () => this.on.send({ type: 'repair' }) }, ...priced(`Vault +${REPAIR_HP}`, cost), h('kbd', {}, 'V'));
  }

  private readyPrompt(s: GameState) {
    const wave = waveFor(s.wave, s.difficulty), kind = KIND_INFO[wave.kind], offers = slateOffers(s), cost = slateCost(s.slates.length);
    return [
      offers.length > 0 && h('div', { class: 'prompt panel slates' },
        h('small', {}, 'Your leftover gems can make a slate, a trap for the path.'),
        ...offers.map((o) => h('button', { class: 'buy', disabled: s.gold < cost, title: describeSlate(o.kind, o.power).join('. '), onclick: () => this.on.lay(o) }, icon(o.kind, 26), ...priced(SLATES[o.kind].name, cost)))),
      h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, `Next: ${wave.count} ${kind.name}`), h('small', {}, kind.hint), h('small', { class: 'armor' }, armorLine(wave.kind))),
        this.repairButton(s),
        h('button', { class: 'primary', onclick: () => this.on.send({ type: 'startWave' }) }, 'Start wave ', h('kbd', { style: 'color:inherit;border-color:#0004' }, 'Space'))),
    ].filter((e) => e !== false);
  }

  private card(s: GameState, t: Tower, index: number, on: boolean) {
    const stop = (run: () => void) => (e: Event) => { e.stopPropagation(); run(); };
    const want = wanted(s, t.kind);
    return h('div', { class: `card panel ${on ? 'on' : ''}`, onclick: () => this.on.select(t.id) },
      h('div', { class: 'top' }, icon(t.kind, 34), h('span', {}, TOWERS[t.kind].name, ' ', h('kbd', {}, String(index + 1)))),
      h('p', {}, describeTower(t.kind)[0] ?? 'Plain, heavy damage'),
      want && h('p', { class: 'want' }, want),
      ...choices(s, t).filter((c) => on || !c.minor).map((c) => h('button', { class: c.special && 'special', onclick: stop(() => this.on.send(c.command)) }, c.kind && icon(c.kind, 20), h('span', {}, c.label), on && c.key && h('kbd', {}, c.key))));
  }
}
