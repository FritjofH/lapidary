import { audio } from './audio';
import { Input, type Position } from './input';
import { TICK, type Point } from './data/balance';
import { RECIPES, TOWERS } from './data/towers';
import { WAVES } from './data/waves';
import { previewAt, type Hover } from './preview';
import { View } from './render/view';
import { clearGame, loadGame, saveGame } from './save';
import { changeSettings, onSettings, settings } from './settings';
import { autoplay } from './sim/autoplay';
import { nextMove, type BotStyle } from './sim/bot';
import type { CombatEvent } from './sim/combat';
import { Game, type Command } from './sim/game';
import { cellIndex } from './sim/grid';
import { STONE } from './sim/state';
import { openBestiary } from './ui/bestiaryPage';
import { h, openPage, pageIsOpen } from './ui/dom';
import { openEnd, openRecords } from './ui/endPage';
import { Floaters } from './ui/floaters';
import { openHelp } from './ui/helpPage';
import { Hud } from './ui/hud';
import { createRecipeBook } from './ui/recipeBook';
import { discover } from './ui/recipeModel';
import { openSettings } from './ui/settingsPage';

const SPEEDS = [1, 2, 4];
const COMMAND_SOUND = { place: 'place', keep: 'keep', merge: 'merge', combine: 'special', removeStone: 'place', upgradeOdds: 'level', startWave: 'wave' } as const;

export interface BotOptions { style: BotStyle; speed: number; seed: number; stopAt: number }

export class App {
  game: Game;
  private readonly view: View;
  private readonly hud: Hud;
  private readonly floaters = new Floaters();
  private readonly book;
  private readonly ui = document.getElementById('ui')!;
  private title: HTMLElement | null = null;
  private selected: number | null = null;
  private stone: Point | null = null;
  private hover: Hover | null = null;
  private readonly input: Input;
  private speed = 1;
  private paused = false;
  private debt = 0;
  private last = performance.now();
  private bot: BotOptions | null = null;
  private botWait = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.view = new View(canvas);
    this.game = new Game(1);
    this.hud = new Hud({
      send: (c) => this.send(c), select: (id) => this.select(id), setSpeed: () => this.nextSpeed(), togglePause: () => this.togglePause(),
      toggleBook: () => this.book.toggle(), showUsing: (kind) => this.book.showUsing(kind), menu: () => this.openMenu(),
    });
    this.book = createRecipeBook({ state: () => this.game.state, onSelect: (id) => this.select(id) });
    this.input = new Input(canvas, {
      active: () => this.title === null, tap: (at) => this.click(at), key: (code) => this.onKey(code), gesture: () => audio.unlock(),
    });
    onSettings((s) => this.view.apply(s));
    this.view.apply(settings);
  }

  start(bot: BotOptions | null) {
    if (bot) {
      this.bot = bot;
      this.play(new Game(bot.seed));
    } else this.showTitle();
    const loop = (now: number) => {
      this.frame(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // --- Screens ---

  showTitle() {
    this.reset(autoplay(7, 'planner', 13).game);
    this.hud.root.remove();
    this.book.root.remove();
    audio.setMood('title');
    const saved = loadGame();
    const item = (label: string, run: () => void, primary = false) => h('button', { class: primary && 'primary', onclick: () => { audio.play('click'); run(); } }, label);
    this.title = h('section', { class: 'title' },
      h('h1', {}, 'Lapidary'),
      h('p', {}, 'Place five gems. Keep one. Wall them in with the rest.'),
      h('nav', {},
        saved && item(`Continue at wave ${saved.wave}`, () => this.play(Game.load(saved)), true),
        item('New game', () => this.newGame(saved !== null), !saved),
        item('How to play', () => openHelp()),
        h('div', { class: 'pair' }, item('Bestiary', () => openBestiary()), item('Records', () => openRecords())),
        item('Settings', () => openSettings())));
    this.ui.append(this.title);
  }

  private newGame(hasSave: boolean) {
    const begin = () => this.play(new Game((Math.random() * 2 ** 32) >>> 0));
    if (!hasSave) { begin(); return; }
    const close = openPage('Start over?', h('div', { style: 'display:grid;gap:16px' }, h('p', {}, 'Your saved game will be replaced.'),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'primary', onclick: () => { close(); begin(); } }, 'Start a new game'), h('button', { onclick: () => close() }, 'Go back'))), { width: '420px' });
  }

  private play(game: Game) {
    this.title?.remove();
    this.title = null;
    this.reset(game);
    this.ui.append(this.floaters.root, this.hud.root, this.book.root);
    this.view.resetCamera();
    audio.setMood('build');
    this.changed();
  }

  private reset(game: Game) {
    this.game = game;
    this.selected = this.stone = this.hover = null;
    this.debt = 0;
    this.paused = false;
    this.view.clear();
  }

  private openMenu() {
    audio.play('click');
    openSettings({ onAbandon: () => { clearGame(); this.leave(); } });
  }

  /** Back to the title, closing whatever page is open. */
  private leave() {
    document.querySelectorAll<HTMLButtonElement>('.page header button').forEach((b) => b.click());
    if (!this.title) this.showTitle();
  }

  // --- Commands ---

  send(c: Command) {
    const error = this.game.dispatch(c);
    if (error) {
      audio.play('refuse');
      this.hud.toast(error, 'bad');
      return;
    }
    this.announce(c);
    if (c.type === 'removeStone') this.stone = null;
    this.changed();
    if (this.shouldAutoStart(c)) this.send({ type: 'startWave' });
  }

  private announce(c: Command) {
    const boss = WAVES[this.game.state.wave - 1].kind === 'boss';
    audio.play(c.type === 'startWave' && boss ? 'boss' : COMMAND_SOUND[c.type]);
    if (c.type === 'startWave') audio.setMood('fight');
    if (c.type === 'combine') this.celebrate(RECIPES[c.recipe].out);
  }

  private shouldAutoStart(c: Command) {
    const chose = c.type === 'keep' || c.type === 'merge';
    return chose && settings.autoStart && this.bot === null;
  }

  private celebrate(kind: string) {
    discover(kind);
    this.hud.toast(`${TOWERS[kind].name} made`, 'gold');
  }

  private changed() {
    const { towers } = this.game.state;
    if (!towers.some((t) => t.id === this.selected)) this.selected = null;
    if (!this.bot) saveGame(this.game.state);
    this.refreshHover();
    this.book.refresh();
  }

  private select(id: number | null) {
    this.selected = id;
    this.stone = null;
  }

  private nextSpeed() { this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]; }
  private togglePause() { this.paused = !this.paused; }

  // --- Input ---

  private click(at: Position) {
    const cell = this.view.pick(at.x, at.y), s = this.game.state;
    const content = cell ? s.cells[cellIndex(cell.x, cell.y)] : 0;
    this.select(content > 0 ? content : null);
    if (!cell) return;
    if (content === STONE) this.stone = cell;
    else if (content === 0 && s.phase === 'place') this.send({ type: 'place', ...cell });
  }

  private onKey(code: string): boolean {
    const action = this.keyAction(code);
    action?.();
    return action !== null;
  }

  private keyAction(code: string): (() => void) | null {
    const slot = /^(?:Digit|Numpad)([1-5])$/.exec(code);
    if (slot) return this.selectSlot(+slot[1] - 1);
    const actions: Record<string, () => void> = {
      Space: () => this.send({ type: 'startWave' }),
      KeyK: () => { if (this.selected !== null) this.send({ type: 'keep', id: this.selected }); },
      KeyB: () => this.book.toggle(),
      KeyP: () => this.togglePause(),
      KeyF: () => this.nextSpeed(),
      KeyM: () => changeSettings({ muted: !settings.muted }),
      Delete: () => this.removeSelectedStone(),
      Backspace: () => this.removeSelectedStone(),
      Escape: () => this.escape(),
    };
    return actions[code] ?? null;
  }

  private selectSlot(i: number): (() => void) | null {
    const gem = this.game.state.towers.filter((t) => t.fresh)[i];
    return gem ? () => this.select(gem.id) : null;
  }

  private removeSelectedStone() { if (this.stone) this.send({ type: 'removeStone', ...this.stone }); }

  private escape() {
    if (this.book.isOpen()) this.book.toggle(false);
    else if (this.selected !== null || this.stone) this.select(null);
    else this.openMenu();
  }

  private refreshHover() {
    const mouse = this.input.mouse, wanted = !this.title && this.game.state.phase === 'place';
    this.hover = mouse && wanted ? previewAt(this.game, this.view.pick(mouse.x, mouse.y), this.hover) : null;
  }

  // --- Loop ---

  /** One frame. Public so that a test can step the game while the browser holds back a covered window. */
  frame(dt: number) {
    const running = !this.paused && !pageIsOpen();
    if (running) this.advance(dt);
    this.input.forEachPan((right, down) => this.view.pan(right, down, dt));
    this.refreshHover();
    if (this.title) this.view.drift(dt);
    this.view.render(this.game, { dt, alpha: running ? this.debt / TICK : 0, selected: this.selected, hover: this.hover });
    this.drainEvents();
    if (!this.title) this.hud.update({ game: this.game, selected: this.selected, stone: this.stone, speed: this.bot?.speed ?? this.speed, paused: this.paused });
  }

  private advance(dt: number) {
    if (this.title || this.bot) this.letBotPlay(dt);
    this.debt += dt * (this.title ? 1 : this.bot?.speed ?? this.speed);
    while (this.debt >= TICK) {
      this.debt -= TICK;
      const before = this.game.state.phase;
      this.game.tick();
      if (before === 'wave' && this.game.state.phase !== 'wave') { this.debt = 0; this.waveEnded(); }
    }
  }

  private letBotPlay(dt: number) {
    this.botWait -= dt;
    const stopped = this.bot !== null && this.game.state.wave > this.bot.stopAt;
    if (this.botWait > 0 || stopped) return;
    this.botWait = this.title ? 0.5 : 0.03;
    const move = nextMove(this.game, this.bot?.style ?? 'planner');
    if (move) this.title ? this.game.dispatch(move) : this.send(move);
  }

  private waveEnded() {
    const s = this.game.state, over = s.phase === 'won' || s.phase === 'lost';
    if (this.title) { if (over) this.reset(autoplay(7, 'planner', 13).game); return; }
    audio.setMood('build');
    this.changed();
    if (over) { this.finish(); return; }
    const mvp = s.towers.find((t) => t.id === this.game.lastMvp);
    this.hud.toast(`Wave ${s.wave - 1} is over.${mvp ? ` Best tower: ${TOWERS[mvp.kind].name}` : ''}`);
  }

  private finish() {
    const s = this.game.state;
    audio.play(s.phase === 'won' ? 'win' : 'lose');
    if (this.bot) return;
    clearGame();
    openEnd(s, { onAgain: () => this.play(new Game((Math.random() * 2 ** 32) >>> 0)), onMenu: () => this.showTitle() });
  }

  private drainEvents() {
    const events = this.game.combat?.events;
    if (!events) return;
    if (!this.title) events.forEach((e) => this.react(e));
    events.length = 0;
  }

  private react(e: CombatEvent) {
    if (e.type !== 'shot') audio.play(e.type === 'hit' && e.crit ? 'crit' : e.type);
    if (settings.damageNumbers) this.floaters.show(e, this.view);
  }
}
