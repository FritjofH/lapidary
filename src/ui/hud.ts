import './hud.css';
import { KILL_BONUS, killBonus, MAX_MVP, ODDS, swapCost } from '../data/balance';
import { SLATES } from '../data/slates';
import { TOWERS } from '../data/towers';
import type { Laying } from '../preview';
import { buildFighters, type Creep } from '../sim/combat';
import type { Game } from '../sim/game';
import { canWish, isBuilding, levelCost } from '../sim/round';
import { STONE, type GameState, type Slate, type Tower } from '../sim/state';
import { cellIndex, pathLength } from '../sim/grid';
import type { Point } from '../data/balance';
import { attackLine, describeSlate, describeTower } from './describe';
import { choices, Dock, wishName, type Choice, type DockActions } from './dock';
import { h, markup } from './dom';
import { short as fmt } from './format';
import { towerIcon } from './icons';
import { Meter } from './meter';
import { FoePanel } from './foePanel';
import { recipesUsing } from './recipeModel';
import { waveProgress, WaveInfo, waveName } from './waveInfo';

export interface HudActions extends Omit<DockActions, 'wish'> {
  setSpeed(): void;
  togglePause(): void;
  toggleBook(): void;
  showUsing(kind: string): void;
  menu(): void;
  bestiary(): void;
  /** The next click picks the tower that trades places with this one. */
  swap(id: number): void;
}

export interface HudModel { game: Game; selected: number | null; foe: Creep | null; stone: Point | null; laying: Laying | null; swapping: number | null; speed: number; paused: boolean }

const icon = (kind: string, size = 32) => markup(towerIcon(kind, size));

/** The tower or slate that the next click moves. */
const aimed = ({ laying, swapping }: HudModel) => laying?.moving?.id ?? swapping;

/** Changes whenever the panels have to be drawn again. */
function panelKey(m: HudModel): string {
  const { game: { state: s }, selected, stone } = m;
  const affordable = s.gold >= (levelCost(s) ?? Infinity), stones = s.cells.filter((c) => c === STONE).length;
  return JSON.stringify([s.phase, s.wave, s.level, affordable, isBuilding(s) && [s.gold, s.castle, s.wish, s.scraps, s.slates, s.seats?.[s.at!].go], aimed(m), selected, stone, stones, s.slates.length, s.swaps, s.towers.map((t) => [t.id, t.kind, t.fresh, t.mvp, killBonus(t.kills)])]);
}

/** The head of a panel about something on the board. */
const panelHead = (kind: string, name: string, close: () => void) =>
  h('div', { class: 'head' }, icon(kind, 44), h('h3', {}, name), h('button', { class: 'icon', 'aria-label': 'Deselect', onclick: close }, '✕'));

const choiceButton = (c: Choice, run: () => void) =>
  h('button', { class: c.special && 'special', onclick: run }, c.kind && icon(c.kind, 22), h('span', {}, c.label), c.key && h('kbd', {}, c.key));

function statCell(name: string, base: number, now: number, text = fmt) {
  const boosted = base > 0 && Math.abs(now - base) > 0.01;
  return h('div', {}, h('dt', {}, name), h('dd', {}, base === 0 ? '–' : text(now), ' ', boosted && h('em', {}, `from ${text(base)}`)));
}

export class Hud {
  readonly root = h('div', { style: 'display:contents' });
  /** Panels along the right edge. */
  readonly side = h('div', { class: 'side' });
  private readonly wave = h('b');
  private readonly waveHint = h('small');
  private readonly vault = h('b');
  private readonly vaultBox = h('div', {}, this.vault, h('small', {}, 'Vault'));
  private readonly gold = h('b');
  private readonly path = h('b');
  private readonly odds: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly pause: HTMLButtonElement;
  private readonly dock: Dock;
  private readonly info = h('aside', { class: 'info panel', 'aria-label': 'Selection' });
  private readonly foe: FoePanel;
  private readonly meter: Meter;
  private readonly waveInfo: WaveInfo;
  private toastTimer = 0;
  private toastBox: HTMLElement | null = null;
  private drawn = '';
  private state: GameState | null = null;

  constructor(private readonly on: HudActions) {
    this.odds = h('button', { class: 'odds', onclick: () => on.send({ type: 'upgradeOdds' }) });
    this.speed = h('button', { title: 'Game speed (F)', onclick: () => on.setSpeed() });
    this.pause = h('button', { class: 'icon', title: 'Pause (P)', onclick: () => on.togglePause() });
    this.dock = new Dock({ ...on, wish: () => this.toggleWish() });
    this.waveInfo = new WaveInfo(() => on.bestiary());
    this.meter = new Meter((id) => on.select(id));
    this.foe = new FoePanel(() => on.select(null));
    this.side.append(this.info, this.foe.root, this.meter.root);
    this.root.append(
      h('div', { class: 'hud' },
        h('div', { class: 'group' },
          h('div', { class: 'stats panel' },
            h('div', { class: 'wave' }, this.waveInfo.button(this.wave, this.waveHint)), this.vaultBox,
            h('div', {}, this.gold, h('small', {}, 'Gold')), h('div', { title: 'Length of the walk through your maze' }, this.path, h('small', {}, 'Path'))),
          this.odds),
        h('div', { class: 'group' },
          h('button', { title: 'Recipe book (B)', onclick: () => on.toggleBook() }, 'Recipes ', h('kbd', {}, 'B')), this.speed, this.pause,
          h('button', { class: 'icon', title: 'Menu (Esc)', 'aria-label': 'Menu', onclick: () => on.menu() }, '☰'))),
      this.waveInfo.root,
      this.side, this.dock.root);
  }

  /** Opens or closes the row of things to wish for, or strengthens the wish already made. */
  toggleWish() {
    const s = this.state;
    if (!s) return;
    if (!canWish(s)) { this.toast(s.wish ? `You wished for ${wishName(s.wish.target)}.` : 'Wish before you place the first gem of a round.', 'bad'); return; }
    if (s.wish) { this.on.send({ type: 'wish', target: s.wish.target }); return; }
    this.dock.wishing = !this.dock.wishing;
    this.drawn = '';
  }

  toast(text: string, tone: 'bad' | 'gold' | 'plain' = 'plain') {
    this.toastBox?.remove();
    clearTimeout(this.toastTimer);
    this.toastBox = h('div', { class: `toast panel ${tone}`, role: 'status' }, text);
    this.root.append(this.toastBox);
    this.toastTimer = window.setTimeout(() => this.toastBox?.remove(), 2600);
  }

  /** Called every frame; it only touches the page where something changed. */
  update(m: HudModel) {
    this.state = m.game.state;
    this.updateBar(m);
    const key = panelKey(m);
    if (key !== this.drawn) {
      this.drawn = key;
      set(this.path, String(Math.round(pathLength(m.game.route))));
      this.drawOdds(m.game.state);
      this.dock.draw(m.game.state, m.selected);
      this.drawInfo(m);
    }
    this.foe.update(m.foe);
    this.meter.update(m.game, m.selected);
    this.waveInfo.update(m.game);
    this.updateRecord([...m.game.state.towers, ...m.game.state.slates].find((t) => t.id === m.selected));
  }

  private updateBar({ game, speed, paused }: HudModel) {
    const s = game.state;
    set(this.wave, game.testing ? 'Damage test' : game.extra ? waveName(game.wave) : `Wave ${s.wave} · ${waveName(game.wave)}`);
    set(this.waveHint, waveProgress(game));
    set(this.vault, String(s.castle));
    this.vaultBox.classList.toggle('low', s.castle <= 30);
    set(this.gold, fmt(s.gold));
    set(this.speed, `${speed}×`);
    set(this.pause, paused ? '▶' : '❚❚');
    this.pause.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  }

  private updateRecord(tower: Tower | undefined) {
    if (!tower || tower.fresh) return;
    set(this.info.querySelector('[data-kills]')!, fmt(tower.kills));
    set(this.info.querySelector('[data-damage]')!, fmt(tower.totalDamage));
  }

  private drawOdds(s: GameState) {
    const cost = levelCost(s), row = ODDS[s.level - 1];
    this.odds.replaceChildren(
      h('span', { class: 'bars', 'aria-hidden': 'true' }, ...row.map((p) => h('i', { style: `height:${Math.max(3, p)}%` }))),
      h('span', {}, `Odds ${s.level} `, cost !== null && h('kbd', {}, 'U'), h('small', {}, cost === null ? 'Best odds' : `Upgrade for ${cost} gold`)));
    this.odds.classList.toggle('ready', cost !== null && s.gold >= cost);
    const names = ['Chipped', 'Flawed', 'Normal', 'Flawless', 'Perfect'];
    const list = (r: readonly number[]) => r.map((p, i) => (p ? `${names[i]} ${p}%` : '')).filter(Boolean).join(', ');
    this.odds.title = `Now: ${list(row)}${cost === null ? '' : `\nNext: ${list(ODDS[s.level])}`}`;
    this.odds.setAttribute('aria-label', `Gem odds level ${s.level}. ${this.odds.title}`);
  }

  private drawInfo(m: HudModel) {
    const { game, selected, stone } = m, again = selected === aimed(m);
    const s = game.state, t = s.towers.find((o) => o.id === selected), slate = s.slates.find((o) => o.id === selected);
    this.info.hidden = false;
    this.info.classList.toggle('fresh', t?.fresh ?? false);
    if (t) this.drawTower(s, t, again);
    else if (slate) this.drawSlate(s, slate, again);
    else this.drawStone(s, stone);
  }

  private drawStone(s: GameState, stone: Point | null) {
    this.info.hidden = !(stone && s.cells[cellIndex(stone.x, stone.y)] === STONE && isBuilding(s));
    if (stone) this.info.replaceChildren(
      h('div', { class: 'head' }, h('h3', {}, 'Stone')), h('p', {}, 'It blocks the path. Remove it to open the way or to build here.'),
      h('div', { class: 'actions' }, h('button', { onclick: () => this.on.send({ type: 'removeStone', ...stone }) }, 'Remove ', h('kbd', {}, 'Del'))));
  }

  private drawSlate(s: GameState, slate: Slate, isMoving: boolean) {
    this.info.replaceChildren(
      panelHead(slate.kind, SLATES[slate.kind].name, () => this.on.select(null)),
      h('ul', {}, ...describeSlate(slate.kind, slate.power).map((line) => h('li', {}, line))),
      h('dl', {}, h('div', {}, h('dt', {}, 'Kills'), h('dd', { 'data-kills': '' })), h('div', {}, h('dt', {}, 'Dealt'), h('dd', { 'data-damage': '' }))),
      isBuilding(s) ? h('div', { class: 'actions' }, h('button', { onclick: () => this.on.lay({ kind: slate.kind, power: slate.power, moving: slate }) }, isMoving ? 'Cancel ' : 'Move ', h('kbd', {}, 'L'))) : '');
  }

  private drawTower(s: GameState, t: Tower, isSwapping: boolean) {
    const def = TOWERS[t.kind], f = buildFighters(s.towers, s.slates).find((o) => o.tower === t)!, attacks = def.damage > 0 ? 1 : 0;
    this.info.replaceChildren(
      panelHead(t.kind, def.name, () => this.on.select(null)),
      h('dl', {}, statCell('Damage', def.damage, f.damage), statCell('Attacks/s', attacks / def.rate, 1 / f.interval, (n) => n.toFixed(1)), statCell('Range', attacks * def.range, f.range, (n) => (n > 30 ? 'All' : n.toFixed(1)))),
      h('ul', {}, ...[attacks && attackLine(t.kind), ...describeTower(t.kind)].map((line) => line && h('li', {}, line))),
      ...(t.fresh ? [] : [recordList(t)]),
      h('div', { class: 'actions' },
        ...choices(s, t).map((c) => choiceButton(c, () => this.on.send(c.command))),
        !t.fresh && isBuilding(s) && this.swapButton(s, t, isSwapping),
        this.usesButton(t.kind)));
  }

  /** Nothing for a tower that no known recipe asks for. */
  private usesButton(kind: string) {
    return recipesUsing(kind).length > 0 && h('button', { onclick: () => this.on.showUsing(kind) }, 'Recipes with this');
  }

  private swapButton(s: GameState, t: Tower, isSwapping: boolean) {
    const cost = swapCost(s.swaps);
    return h('button', { disabled: s.gold < cost || s.towers.filter((o) => !o.fresh).length < 2, title: 'Trade places with another tower', onclick: () => this.on.swap(t.id) }, h('span', {}, isSwapping ? 'Cancel swap' : `Swap · ${cost} gold`), h('kbd', {}, 'R'));
  }
}

const killTitle = `Every ${KILL_BONUS.every} kills add ${KILL_BONUS.amount * 100}% damage from the next wave on, up to ${KILL_BONUS.most * 100}%.`;

function recordList(t: Tower) {
  const bonus = killBonus(t.kills);
  return h('dl', {}, h('div', { title: killTitle }, h('dt', {}, 'Kills'), h('dd', {}, h('span', { 'data-kills': '' }), bonus > 0 && h('em', {}, ` +${Math.round(bonus * 100)}%`))), h('div', {}, h('dt', {}, 'Dealt'), h('dd', { 'data-damage': '' })),
    h('div', { title: `Best damage in a wave gives a stack: +10% damage. At ${MAX_MVP} it also strengthens its neighbours.` }, h('dt', {}, 'MVP'), h('dd', {}, `${t.mvp} of ${MAX_MVP}`)));
}

function set(el: Element, text: string) { if (el.textContent !== text) el.textContent = text; }
