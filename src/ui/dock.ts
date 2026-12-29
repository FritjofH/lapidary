import { ARMOR_NAMES, ATTACK_NAMES, FINAL_COATS, matchOf, type AttackType } from '../data/armor';
import { DOWNGRADE_COST, MAX_WISH, REPAIR_HP, repairCost, WISH_CHANCE, wishCost } from '../data/balance';
import { SLATE_KINDS, SLATES, type SlateKind } from '../data/slates';
import { GEM_NAMES, GEM_TYPES, RECIPES, TOWERS, type GemType } from '../data/towers';
import { GILDED, KIND_INFO, type Wave } from '../data/waves';
import type { Laying } from '../preview';
import type { Command } from '../sim/game';
import { recipesFor } from '../sim/recipes';
import { extraIn, slatePrice, vaultOf, waveIn } from '../sim/relics';
import { canHope, canUndo, canWish, isBuilding, mergeResult } from '../sim/round';
import { gemsPerRound, isOwn, ownGems, players } from '../sim/seats';
import { slateOffers } from '../sim/slates';
import type { GameState, Tower, Wish } from '../sim/state';
import { describeSlate, describeTower } from './describe';
import { h, markup } from './dom';
import { towerIcon } from './icons';
import { partsToFind, wanted } from './recipeModel';
import { relicCards } from './relicPanel';

const COUNTED: Record<number, string> = { 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

export interface DockActions {
  send(c: Command): void;
  select(id: number | null): void;
  lay(laying: Laying): void;
  wish(): void;
}

const icon = (kind: string, size = 32) => markup(towerIcon(kind, size));

/** What to bring against a wave. */
function armorLine({ kind, coat }: Wave) {
  if (kind === 'final') return `Wears ${FINAL_COATS.map((c) => ARMOR_NAMES[c]).join(', then ')}`;
  const { weakest, weak, firm, firmest } = matchOf(coat)!, names = (a: AttackType, b: AttackType) => `${ATTACK_NAMES[a]}, ${ATTACK_NAMES[b]}`;
  return `${ARMOR_NAMES[coat]}: weak to ${names(weakest, weak)} · resists ${names(firmest, firm)}`;
}

/** Name of what a wish is for. */
export const wishName = (target: Wish['target']) => (Object.hasOwn(SLATES, target) ? `the ${SLATES[target as SlateKind].name}` : GEM_NAMES[target as GemType]);

function wishLine({ target, strength }: Wish) {
  const share = `${Math.round(WISH_CHANCE[strength - 1] * 100)}% of gems follow it`;
  return `You wished for ${wishName(target)}: ${share}${strength === MAX_WISH ? ', one quality better' : ''}.`;
}

const roundHint = ({ wish }: GameState) => (wish ? h('small', {}, wishLine(wish)) : h('small', { class: 'basics' }, 'Each one is random. You keep one; the rest turn to stone.'));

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
  if (t.fresh) return s.phase === 'choose' && isOwn(s, t) ? [...freshChoices(s, t), ...recipeChoices(s, t), ...downgradeChoice(t)] : [];
  return isBuilding(s) ? recipeChoices(s, t) : [];
}

/** What a gem is good for: first of all the marked recipe, of which it can be a part of `out`. */
function wantLine(s: GameState, kind: string, out: string | undefined) {
  if (out) return h('p', { class: 'want planned' }, `Marked: part of ${TOWERS[out].name}`);
  const want = wanted(s, kind);
  return want && h('p', { class: 'want' }, want);
}

const choiceLook = ({ special, kind }: Choice, plan: ReadonlyMap<string, string>) => `${special ? 'special' : ''} ${kind && plan.has(kind) ? 'planned' : ''}`;

/** The bottom of the screen: what to do next. */
export class Dock {
  readonly root = h('div', { class: 'dock' });
  /** True while the row of gems to wish for is open. */
  wishing = false;

  constructor(private readonly on: DockActions) {}

  draw(s: GameState, selected: number | null) {
    const scroll = this.root.querySelector('.hand')?.scrollLeft ?? 0;
    const fresh = ownGems(s);
    if (s.expedition?.offer) {
      this.root.replaceChildren(...relicCards(s, s.expedition.offer, (relic) => this.on.send({ type: 'relic', relic })));
    } else if (s.phase === 'place') {
      this.root.replaceChildren(...this.placePrompt(s, fresh));
    } else if (s.phase === 'choose') {
      this.root.replaceChildren(this.pick(s, fresh.find((t) => t.id === selected)), h('div', { class: 'hand' }, ...fresh.map((t, i) => this.card(s, t, i, t.id === selected))));
      this.root.querySelector('.hand')!.scrollLeft = scroll;
    } else if (s.phase === 'ready') {
      this.root.replaceChildren(...this.readyPrompt(s));
    } else this.root.replaceChildren();
  }

  /** Points a key at one of the relics on offer. The same key again takes it. */
  pointAtRelic(i: number) {
    const card = this.root.querySelectorAll<HTMLButtonElement>('.relic')[i];
    if (card && card === document.activeElement) card.click();
    else card?.focus();
  }

  private placePrompt(s: GameState, fresh: Tower[]) {
    const all = gemsPerRound(s), left = all - fresh.length, cost = wishCost(s.wave, (s.wish?.strength ?? 0) + 1);
    this.wishing &&= canWish(s) && s.wish === null;
    return [
      this.wishing && this.wishRow(s, cost),
      h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, left === all ? `Place ${COUNTED[all]} gems` : `${left} more to place`),
          roundHint(s)),
        h('div', { class: 'sockets' }, ...Array.from({ length: all }, (_, i) => h('span', { class: fresh[i] && 'full' }, fresh[i] && icon(fresh[i].kind, 26)))),
        this.undoButton(s),
        this.wishButton(s, cost),
        this.repairButton(s)),
    ].filter((e) => e !== false);
  }

  private undoButton(s: GameState) {
    return canUndo(s) && h('button', { class: 'undo', title: 'Take back the gem you placed last, and place it again. Once a round.', onclick: () => this.on.send({ type: 'undo' }) }, 'Undo ', h('kbd', {}, 'Del'));
  }

  /** Above the gems: a way back, and on a phone all about the selected gem, because the cards are too small for it there. */
  private pick(s: GameState, t: Tower | undefined) {
    const about = t ? [h('b', {}, TOWERS[t.kind].name), ...this.details(s, t, true)] : [h('p', {}, 'Tap a gem to see what it does.')];
    return h('div', { class: 'pick' }, h('div', { class: 'about panel' }, ...about), this.undoButton(s));
  }

  private wishButton(s: GameState, cost: number) {
    return canWish(s) && h('button', { class: 'buy', disabled: s.gold < cost, 'aria-expanded': String(this.wishing), onclick: () => this.on.wish() },
      ...priced(s.wish ? 'Stronger wish' : 'Wish', cost), h('kbd', {}, 'I'));
  }

  private wishRow(s: GameState, cost: number) {
    const wish = (target: Wish['target']) => { this.wishing = false; this.on.send({ type: 'wish', target }); };
    const planned = new Set([...partsToFind(s).keys()].map((kind) => TOWERS[kind].gem?.type));
    const button = (target: Wish['target'], picture: string, title: string) => canHope(s, target) &&
      h('button', { title, class: planned.has(target as GemType) && 'planned', 'aria-label': `Wish for ${wishName(target)}`, disabled: s.gold < cost, onclick: () => wish(target) }, icon(picture, 28));
    return h('div', { class: 'prompt panel wishes' },
      h('small', {}, `Pick a gem, or a slate to get its gems. ${Math.round(WISH_CHANCE[0] * 100)}% of this round's gems will follow your wish, and you can pay to make it stronger.`),
      h('div', {}, ...GEM_TYPES.map((g) => button(g, `${g}5`, GEM_NAMES[g]))),
      h('div', {}, ...SLATE_KINDS.map((k) => button(k, k, `${SLATES[k].name}: ${SLATES[k].gems.map((g) => GEM_NAMES[g]).join(' + ')}`))));
  }

  private repairButton(s: GameState) {
    const cost = repairCost(s.repairs);
    return s.castle < vaultOf(s) && h('button', { class: 'buy', disabled: s.gold < cost, title: 'Repair the vault', onclick: () => this.on.send({ type: 'repair' }) }, ...priced(`Vault +${REPAIR_HP}`, cost), h('kbd', {}, 'V'));
  }

  private readyPrompt(s: GameState) {
    const wave = waveIn(s, s.wave, players(s)), kind = KIND_INFO[wave.kind], offers = slateOffers(s), cost = slatePrice(s), then = extraIn(s, s.wave, players(s));
    return [
      offers.length > 0 && h('div', { class: 'prompt panel slates' },
        h('small', {}, 'Your leftover gems can make a slate, a trap for the path.'),
        ...offers.map((o) => h('button', { class: 'buy', disabled: s.gold < cost, title: describeSlate(o.kind, o.power).join('. '), onclick: () => this.on.lay(o) }, icon(o.kind, 26), ...priced(SLATES[o.kind].name, cost)))),
      h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, wave.count === 1 ? `Next: ${kind.name}` : `Next: ${wave.count} ${wave.gilded ? 'gilded ' : ''}${kind.name}`), h('small', {}, wave.gilded ? `Tougher than usual, but worth ${GILDED.bounty} times the gold. ${kind.hint}` : kind.hint), h('small', { class: 'armor' }, armorLine(wave)), then && h('small', { class: 'then' }, `Right after it: ${KIND_INFO[then.kind].name}`)),
        this.repairButton(s),
        this.startButton(s)),
    ].filter((e) => e !== false);
  }

  private startButton({ seats, at }: GameState) {
    if (seats?.[at!].go) return h('b', {}, 'Waiting for the others');
    return h('button', { class: 'primary', onclick: () => this.on.send({ type: 'startWave' }) }, seats ? 'Ready ' : 'Start wave ', h('kbd', { style: 'color:inherit;border-color:#0004' }, 'Space'));
  }

  private card(s: GameState, t: Tower, index: number, on: boolean) {
    const special = choices(s, t).some((c) => c.kind), planned = partsToFind(s).has(t.kind);
    return h('div', { class: `card panel ${on ? 'on' : ''} ${special ? 'makes' : ''} ${planned ? 'planned' : ''}`, onclick: () => this.on.select(t.id) },
      h('div', { class: 'top' }, icon(t.kind, 34), h('span', {}, TOWERS[t.kind].name, ' ', h('kbd', {}, String(index + 1)))),
      ...this.details(s, t, on));
  }

  /** What a new gem does, and what can be done with it. */
  private details(s: GameState, t: Tower, on: boolean) {
    const stop = (run: () => void) => (e: Event) => { e.stopPropagation(); run(); };
    const plan = partsToFind(s), button = (c: Choice) => h('button', { class: choiceLook(c, plan), onclick: stop(() => this.on.send(c.command)) }, c.kind && icon(c.kind, 20), h('span', {}, c.label), on && c.key && h('kbd', {}, c.key));
    return [
      h('p', {}, describeTower(t.kind)[0] ?? 'Plain, heavy damage'),
      wantLine(s, t.kind, plan.get(t.kind)),
      ...choices(s, t).filter((c) => on || !c.minor).map(button),
    ];
  }
}
