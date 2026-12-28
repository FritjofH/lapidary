import './hud.css';
import { GEMS_PER_ROUND, MAX_MVP, ODDS } from '../data/balance';
import { RECIPES, TOWERS } from '../data/towers';
import { KIND_INFO, WAVES } from '../data/waves';
import { buildFighters } from '../sim/combat';
import type { Command, Game } from '../sim/game';
import { progress, recipesFor } from '../sim/recipes';
import { isBuilding, levelCost, mergeResult } from '../sim/round';
import { STONE, type GameState, type Tower } from '../sim/state';
import { cellIndex, pathLength } from '../sim/grid';
import type { Point } from '../data/balance';
import { describeTower } from './describe';
import { h, markup } from './dom';
import { short as fmt } from './format';
import { towerIcon } from './icons';
import { Meter } from './meter';

export interface HudActions {
  send(c: Command): void;
  select(id: number | null): void;
  setSpeed(): void;
  togglePause(): void;
  toggleBook(): void;
  showUsing(kind: string): void;
  menu(): void;
}

export interface HudModel { game: Game; selected: number | null; stone: Point | null; speed: number; paused: boolean }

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

/** Changes whenever the panels have to be drawn again. */
function panelKey({ game: { state: s }, selected, stone }: HudModel): string {
  const affordable = s.gold >= (levelCost(s) ?? Infinity), stones = s.cells.filter((c) => c === STONE).length;
  return JSON.stringify([s.phase, s.wave, s.level, affordable, selected, stone, stones, s.towers.map((t) => [t.id, t.kind, t.fresh, t.mvp])]);
}

function statCell(name: string, base: number, now: number, text = fmt) {
  const boosted = base > 0 && Math.abs(now - base) > 0.01;
  return h('div', {}, h('dt', {}, name), h('dd', {}, base === 0 ? '–' : text(now), ' ', boosted && h('em', {}, `from ${text(base)}`)));
}

export class Hud {
  readonly root = h('div', { style: 'display:contents' });
  private readonly wave = h('b');
  private readonly waveHint = h('small');
  private readonly vault = h('b');
  private readonly vaultBox = h('div', {}, this.vault, h('small', {}, 'Vault'));
  private readonly gold = h('b');
  private readonly path = h('b');
  private readonly odds: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly pause: HTMLButtonElement;
  private readonly dock = h('div', { class: 'dock' });
  private readonly info = h('aside', { class: 'info panel', 'aria-label': 'Selection' });
  private readonly meter: Meter;
  private toastTimer = 0;
  private toastBox: HTMLElement | null = null;
  private drawn = '';

  constructor(private readonly on: HudActions) {
    this.odds = h('button', { class: 'odds', onclick: () => on.send({ type: 'upgradeOdds' }) });
    this.speed = h('button', { title: 'Game speed (F)', onclick: () => on.setSpeed() });
    this.pause = h('button', { class: 'icon', title: 'Pause (P)', onclick: () => on.togglePause() });
    this.meter = new Meter((id) => on.select(id));
    this.root.append(
      h('div', { class: 'hud' },
        h('div', { class: 'group' },
          h('div', { class: 'stats panel' },
            h('div', { class: 'wave' }, this.wave, this.waveHint), this.vaultBox,
            h('div', {}, this.gold, h('small', {}, 'Gold')), h('div', { title: 'Length of the walk through your maze' }, this.path, h('small', {}, 'Path'))),
          this.odds),
        h('div', { class: 'group' },
          h('button', { title: 'Recipe book (B)', onclick: () => on.toggleBook() }, 'Recipes ', h('kbd', {}, 'B')), this.speed, this.pause,
          h('button', { class: 'icon', title: 'Menu (Esc)', 'aria-label': 'Menu', onclick: () => on.menu() }, '☰'))),
      h('div', { class: 'side' }, this.info, this.meter.root), this.dock);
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
    this.updateBar(m);
    const key = panelKey(m);
    if (key !== this.drawn) {
      this.drawn = key;
      set(this.path, String(Math.round(pathLength(m.game.route))));
      this.drawOdds(m.game.state);
      this.drawDock(m.game.state, m.selected);
      this.drawInfo(m);
    }
    this.meter.update(m.game, m.selected);
    this.updateRecord(m.game.state.towers.find((t) => t.id === m.selected));
  }

  private updateBar({ game, speed, paused }: HudModel) {
    const s = game.state, wave = WAVES[s.wave - 1], kind = KIND_INFO[wave.kind];
    set(this.wave, `Wave ${s.wave} · ${kind.name}`);
    set(this.waveHint, s.phase === 'wave' ? `${game.combat?.remaining ?? 0} of ${wave.count} left` : `${wave.count} × ${fmt(wave.hp)} HP`);
    this.wave.parentElement!.title = kind.hint;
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

  private drawDock(s: GameState, selected: number | null) {
    const scroll = this.dock.querySelector('.hand')?.scrollLeft ?? 0;
    const fresh = s.towers.filter((t) => t.fresh);
    if (s.phase === 'place') {
      const left = GEMS_PER_ROUND - fresh.length;
      this.dock.replaceChildren(h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, left === GEMS_PER_ROUND ? 'Place five gems' : `${left} more to place`), h('small', {}, 'Each one is random. You keep one; the rest turn to stone.')),
        h('div', { class: 'sockets' }, ...Array.from({ length: GEMS_PER_ROUND }, (_, i) => h('span', { class: fresh[i] && 'full' }, fresh[i] && icon(fresh[i].kind, 26))))));
    } else if (s.phase === 'choose') {
      this.dock.replaceChildren(h('div', { class: 'hand' }, ...fresh.map((t, i) => this.card(s, t, i, t.id === selected))));
      this.dock.querySelector('.hand')!.scrollLeft = scroll;
    } else if (s.phase === 'ready') {
      const wave = WAVES[s.wave - 1], kind = KIND_INFO[wave.kind];
      this.dock.replaceChildren(h('div', { class: 'prompt panel' },
        h('div', {}, h('b', {}, `Next: ${wave.count} ${kind.name}`), h('small', {}, kind.hint)),
        h('button', { class: 'primary', onclick: () => this.on.send({ type: 'startWave' }) }, 'Start wave ', h('kbd', { style: 'color:inherit;border-color:#0004' }, 'Space'))));
    } else this.dock.replaceChildren();
  }

  private card(s: GameState, t: Tower, index: number, on: boolean) {
    const stop = (run: () => void) => (e: Event) => { e.stopPropagation(); run(); };
    const want = wanted(s, t.kind);
    return h('div', { class: `card panel ${on ? 'on' : ''}`, onclick: () => this.on.select(t.id) },
      h('div', { class: 'top' }, icon(t.kind, 34), h('span', {}, TOWERS[t.kind].name, ' ', h('kbd', {}, String(index + 1)))),
      h('p', {}, describeTower(t.kind)[0] ?? 'Plain, heavy damage'),
      want && h('p', { class: 'want' }, want),
      ...this.choices(s, t).map((c) => h('button', { class: c.special && 'special', onclick: stop(() => this.on.send(c.command)) }, c.kind && icon(c.kind, 20), h('span', {}, c.label), on && c.key && h('kbd', {}, c.key))));
  }

  /** What the player can do with a gem of this round, or with a kept gem that completes a recipe. */
  private choices(s: GameState, t: Tower): { label: string; command: Command; kind?: string; special?: boolean; key?: string }[] {
    const list: { label: string; command: Command; kind?: string; special?: boolean; key?: string }[] = [];
    if (t.fresh && s.phase === 'choose') {
      list.push({ label: 'Keep', key: 'K', command: { type: 'keep', id: t.id } });
      for (const count of [2, 4] as const) {
        const kind = mergeResult(s, t, count);
        if (kind) list.push({ label: `Merge ${count}: ${TOWERS[kind].name}`, kind, key: 'G', command: { type: 'merge', id: t.id, count } });
      }
    }
    if (isBuilding(s) && (!t.fresh || s.phase === 'choose'))
      for (const recipe of recipesFor(s, t.id)) {
        const kind = RECIPES[recipe].out;
        list.push({ label: `Make ${TOWERS[kind].name}`, kind, special: true, key: 'C', command: { type: 'combine', id: t.id, recipe } });
      }
    return list;
  }

  private drawInfo({ game, selected, stone }: HudModel) {
    const s = game.state, t = s.towers.find((o) => o.id === selected);
    this.info.hidden = !t && !(stone && s.cells[cellIndex(stone.x, stone.y)] === STONE && isBuilding(s));
    this.info.classList.toggle('fresh', t?.fresh ?? false);
    if (t) this.drawTower(s, t);
    else if (stone) this.info.replaceChildren(
      h('div', { class: 'head' }, h('h3', {}, 'Stone')), h('p', {}, 'It blocks the path. Remove it to open the way or to build here.'),
      h('div', { class: 'actions' }, h('button', { onclick: () => this.on.send({ type: 'removeStone', ...stone }) }, 'Remove ', h('kbd', {}, 'Del'))));
  }

  private drawTower(s: GameState, t: Tower) {
    const def = TOWERS[t.kind], f = buildFighters(s.towers).find((o) => o.tower === t)!, attacks = def.damage > 0 ? 1 : 0;
    this.info.replaceChildren(
      h('div', { class: 'head' }, icon(t.kind, 44), h('h3', {}, def.name), h('button', { class: 'icon', 'aria-label': 'Deselect', onclick: () => this.on.select(null) }, '✕')),
      h('dl', {}, statCell('Damage', def.damage, f.damage), statCell('Attacks/s', attacks / def.rate, 1 / f.interval, (n) => n.toFixed(1)), statCell('Range', attacks * def.range, f.range, (n) => (n > 30 ? 'All' : n.toFixed(1)))),
      h('ul', {}, ...describeTower(t.kind).map((line) => h('li', {}, line))),
      ...(t.fresh ? [] : [recordList(t)]),
      h('div', { class: 'actions' },
        ...this.choices(s, t).map((c) => h('button', { class: c.special && 'special', onclick: () => this.on.send(c.command) }, c.kind && icon(c.kind, 22), h('span', {}, c.label), c.key && h('kbd', {}, c.key))),
        h('button', { onclick: () => this.on.showUsing(t.kind) }, 'Recipes with this')));
  }
}

function recordList(t: Tower) {
  return h('dl', {}, h('div', {}, h('dt', {}, 'Kills'), h('dd', { 'data-kills': '' })), h('div', {}, h('dt', {}, 'Dealt'), h('dd', { 'data-damage': '' })),
    h('div', { title: `Best damage in a wave gives a stack: +10% damage. At ${MAX_MVP} it also strengthens its neighbours.` }, h('dt', {}, 'MVP'), h('dd', {}, `${t.mvp} of ${MAX_MVP}`)));
}

function set(el: Element, text: string) { if (el.textContent !== text) el.textContent = text; }
