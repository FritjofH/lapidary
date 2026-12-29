import { audio } from './audio';
import { dailyGame } from './daily';
import { FrameWatch } from './frameWatch';
import { Input, type Position } from './input';
import type { KeyAction } from './keys';
import { ARMOR_NAMES, ATTACK_NAMES, matchOf } from './data/armor';
import { medalFor, MEDALS, SIZE, TESTS, TICK, type Point } from './data/balance';
import type { Difficulty } from './data/difficulty';
import { SLATES } from './data/slates';
import { RECIPES, TOWERS } from './data/towers';
import { PACKRAT, type CreepKind } from './data/waves';
import { contentAt, cursorAt, previewAt, previewSlate, type Hover, type Laying } from './preview';
import { Race } from './race';
import { Link, relayAddress } from './net/link';
import { myName, seatHere } from './net/me';
import { View } from './render/view';
import { remember } from './history';
import { clearGame, loadGame, saveGame, recordEndless } from './save';
import { changeSettings, onSettings, settings } from './settings';
import { autoplay } from './sim/autoplay';
import { nextMove, type BotStyle } from './sim/bot';
import type { CombatEvent, Creep } from './sim/combat';
import { Game, type Command } from './sim/game';
import { recipesFor } from './sim/recipes';
import { slateOffers } from './sim/slates';
import { isBuilding, mergeResult } from './sim/round';
import { STONE, type GameState, type Tower } from './sim/state';
import { openBestiary } from './ui/bestiaryPage';
import { boardCursor, installCursors } from './ui/cursors';
import { h, pageIsOpen } from './ui/dom';
import { openDaily } from './ui/dailyPage';
import { openEnd } from './ui/endPage';
import { Floaters } from './ui/floaters';
import { openHelp } from './ui/helpPage';
import { num } from './ui/format';
import { Hud } from './ui/hud';
import { openNewGame } from './ui/newGamePage';
import { createRecipeBook } from './ui/recipeBook';
import { discover } from './ui/recipeModel';
import { invitedTo, openTogether } from './ui/roomPage';
import { openSettings } from './ui/settingsPage';
import { openStats } from './ui/statsPage';

const SPEEDS = [1, 2, 4];
const COMMAND_SOUND = { place: 'place', keep: 'keep', merge: 'merge', combine: 'special', removeStone: 'place', upgradeOdds: 'level', startWave: 'wave', wish: 'level', downgrade: 'place', repair: 'mend', swap: 'place', endless: 'wave', slate: 'place', moveSlate: 'place' } as const;

const freshGame = (difficulty: Difficulty) => Game.begin((Math.random() * 2 ** 32) >>> 0, difficulty);

const BIG: readonly CreepKind[] = ['boss', 'final', 'test', 'packrat'];

/** What the last damage test brought. */
function testLine({ tests, testTimes, wave }: GameState) {
  const test = TESTS.indexOf(wave - 1), score = tests.at(-1)!, time = testTimes.at(-1) ?? null, medal = medalFor(test, score);
  if (time !== null) return `You killed the colossus in ${num(time)} seconds! A gold medal, worth ${MEDALS[test].gold.gold} gold.`;
  return `Damage test: ${num(score)} damage. ${medal ? `A ${medal} medal, worth ${MEDALS[test][medal].gold} gold!` : `Bronze takes ${num(MEDALS[test].bronze.score)}.`}`;
}

export interface BotOptions { style: BotStyle; speed: number; seed: number; stopAt: number }

export class App {
  game: Game;
  private readonly view: View;
  private readonly hud: Hud;
  private readonly floaters = new Floaters();
  private readonly book;
  private readonly ui = document.getElementById('ui')!;
  private title: HTMLElement | null = null;
  private race: Race | null = null;
  private selected: number | null = null;
  private stone: Point | null = null;
  private hover: Hover | null = null;
  /** The slate that the next click lays down. */
  laying: Laying | null = null;
  /** The tower that trades places with the next one clicked. */
  swapping: number | null = null;
  private readonly input: Input;
  private readonly showCursor;
  /** The cell steered with the arrow keys; moving the mouse takes over again. */
  private cursor: Point | null = null;
  private lastMouse: Position | null = null;
  private readonly smooth = new FrameWatch(() => this.view.lowerResolution(), () => this.view.undoLowerResolution());
  private speed = 1;
  private paused = false;
  private debt = 0;
  private last = performance.now();
  private bot: BotOptions | null = null;
  private botWait = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.view = new View(canvas);
    this.showCursor = boardCursor(canvas);
    installCursors();
    this.game = new Game(1);
    this.hud = new Hud({
      send: (c) => this.send(c), select: (id) => this.select(id), setSpeed: () => this.nextSpeed(), togglePause: () => this.togglePause(),
      toggleBook: () => this.book.toggle(), showUsing: (kind) => this.book.showUsing(kind), menu: () => this.openMenu(),
      bestiary: () => { openBestiary(this.game.state.wave); },
      lay: (laying) => this.lay(laying), swap: (id) => this.beginSwap(id),
    });
    this.book = createRecipeBook({ state: () => this.game.state, onSelect: (id) => this.select(id) });
    this.input = new Input(canvas, {
      active: () => this.title === null, tap: (at) => this.click(at), action: (action) => this.actions[action](), slot: (i) => this.selectSlot(i), gesture: () => audio.unlock(),
    });
    onSettings((s) => this.view.apply(s));
    this.view.apply(settings);
  }

  start(bot: BotOptions | null) {
    if (bot) {
      this.bot = bot;
      this.play(new Game(bot.seed));
    } else {
      this.showTitle();
      this.followInvitation();
    }
    const loop = (now: number) => {
      this.smooth.add(now - this.last);
      this.frame(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // --- Screens ---

  showTitle() {
    this.race?.leave();
    this.race = null;
    this.reset(autoplay(7, 'planner', 13).game);
    this.hud.root.remove();
    this.book.root.remove();
    audio.setMood('title');
    const stored = loadGame(), saved = stored && stored.towers.length > 0 ? stored : null;
    const item = (label: string, run: () => void, primary = false) => h('button', { class: primary && 'primary', onclick: () => { audio.play('click'); run(); } }, label);
    this.title = h('section', { class: 'title' },
      h('h1', {}, 'Lapidary'),
      h('p', {}, 'Place five gems. Keep one. Wall them in with the rest.'),
      h('nav', {},
        saved && item(`Continue at wave ${saved.wave}`, () => this.play(Game.load(saved)), true),
        item('New game', () => this.newGame(saved !== null), !saved),
        relayAddress() !== '' && item('Play together', () => this.openTogether(null)),
        item('Daily game', () => openDaily({ hasSave: saved !== null, onStart: (game) => this.play(game) })),
        item('How to play', () => openHelp()),
        h('div', { class: 'pair' }, item('Bestiary', () => openBestiary()), item('Statistics', () => openStats())),
        item('Settings', () => openSettings())));
    this.ui.append(this.title);
  }

  private openTogether(code: string | null) { openTogether({ code, onStart: (link) => this.startRace(link) }); }

  /** Opened with the code of a room in the address: back into a game that runs, or to the door of a new one. */
  private followInvitation() {
    const code = invitedTo();
    if (code === null || relayAddress() === '') return;
    if (seatHere(code) === null) { this.openTogether(code); return; }
    Link.join(code, myName()).then((link) => {
      if (link.room!.started) { this.startRace(link); return; }
      link.close();
      this.openTogether(code);
    }, () => this.openTogether(code));
  }

  private startRace(link: Link) {
    const race = new Race(link);
    this.play(race.game());
    this.race = race;
    this.hud.side.prepend(race.panel.root);
  }

  private newGame(hasSave: boolean) {
    openNewGame({ hasSave, onStart: (difficulty) => this.play(freshGame(difficulty)) });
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
    this.selected = this.stone = this.hover = this.cursor = this.laying = this.swapping = null;
    this.debt = 0;
    this.paused = false;
    this.view.clear();
  }

  private openMenu() {
    audio.play('click');
    openSettings({ onAbandon: () => { if (!this.race) clearGame(); this.leave(); } });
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
    const horn = c.type === 'startWave' && BIG.includes(this.game.wave.kind);
    audio.play(horn ? 'boss' : COMMAND_SOUND[c.type]);
    if (c.type === 'startWave') audio.setMood('fight');
    if (c.type === 'combine') this.celebrate(RECIPES[c.recipe].out);
    if (c.type === 'swap') this.hud.toast('The towers traded places.');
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
    const { towers, slates } = this.game.state;
    this.laying = this.swapping = null;
    if (![...towers, ...slates].some((t) => t.id === this.selected)) this.selected = null;
    if (this.race) this.race.save(this.game.state);
    else if (!this.bot) saveGame(this.game.state);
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
    this.cursor = null;
    this.useCell(this.view.pick(at.x, at.y));
  }

  private beginSwap(id: number) {
    this.laying = null;
    this.swapping = id;
    this.hud.toast('Click the tower to trade places with. Esc cancels.');
  }

  private lay(laying: Laying | null) {
    this.laying = laying;
    this.swapping = null;
    if (laying) this.hud.toast(`Click the path to lay the ${SLATES[laying.kind].name}. Esc cancels.`);
  }

  private layAt(cell: Point, { kind, moving }: Laying) {
    this.send(moving ? { type: 'moveSlate', id: moving.id, ...cell } : { type: 'slate', slate: kind, ...cell });
  }

  /** Selects what stands on a cell, or places a gem there. */
  private useCell(cell: Point | null) {
    if (cell && this.swapping !== null) { this.send({ type: 'swap', id: this.swapping, other: contentAt(this.game.state, cell) }); return; }
    if (cell && this.laying) { this.layAt(cell, this.laying); return; }
    const content = cell ? contentAt(this.game.state, cell) : 0;
    this.select(content > 0 ? content : null);
    if (cell) this.useGround(cell, content);
  }

  private useGround(cell: Point, content: number) {
    if (content === STONE) this.stone = cell;
    else if (content === 0 && this.game.state.phase === 'place') this.send({ type: 'place', ...cell });
  }

  private readonly actions: Record<KeyAction, () => void> = {
    left: () => this.moveCursor(-1, 0), right: () => this.moveCursor(1, 0), up: () => this.moveCursor(0, -1), down: () => this.moveCursor(0, 1),
    act: () => { if (this.cursor) this.useCell(this.cursor); },
    keep: () => this.withSelected((t) => this.send({ type: 'keep', id: t.id })),
    merge: () => this.withSelected((t) => this.send({ type: 'merge', id: t.id, count: mergeResult(this.game.state, t, 4) ? 4 : 2 })),
    combine: () => this.combineSelected(),
    start: () => this.send({ type: 'startWave' }),
    odds: () => this.send({ type: 'upgradeOdds' }),
    wish: () => this.hud.toggleWish(),
    downgrade: () => this.withSelected((t) => this.send({ type: 'downgrade', id: t.id })),
    repair: () => this.send({ type: 'repair' }),
    swap: () => this.withSelected((t) => this.swapKey(t)),
    slate: () => this.slateKey(),
    remove: () => { if (this.stone) this.send({ type: 'removeStone', ...this.stone }); },
    next: () => this.selectNext(),
    speed: () => this.nextSpeed(), pause: () => this.togglePause(),
    book: () => this.book.toggle(), help: () => { openHelp(); },
    turnLeft: () => this.view.orbit(-0.12, 1), turnRight: () => this.view.orbit(0.12, 1),
    zoomIn: () => this.view.orbit(0, 0.9), zoomOut: () => this.view.orbit(0, 1 / 0.9), home: () => this.view.resetCamera(),
    meter: () => changeSettings({ meter: !settings.meter }),
    waveInfo: () => changeSettings({ waveInfo: !settings.waveInfo }),
    mute: () => { changeSettings({ muted: !settings.muted }); this.hud.toast(settings.muted ? 'Sound off' : 'Sound on'); },
    back: () => this.escape(),
  };

  private moveCursor(dx: number, dy: number) {
    // A button clicked earlier would otherwise still take the next Enter.
    (document.activeElement as HTMLElement | null)?.blur();
    const from = this.cursor ?? this.hover ?? { x: 18, y: 17 }, limit = (v: number) => Math.min(SIZE - 1, Math.max(0, v));
    this.cursor = { x: limit(from.x + dx), y: limit(from.y + dy) };
    this.view.reveal(this.cursor);
  }

  private withSelected(run: (tower: Tower) => void) {
    const tower = this.game.state.towers.find((t) => t.id === this.selected);
    if (tower) run(tower);
    else this.hud.toast('Select a gem first.', 'bad');
  }

  private slateKey() {
    const s = this.game.state, moving = s.slates.find((o) => o.id === this.selected), offers = slateOffers(s);
    const next = moving ?? offers[(offers.findIndex((o) => o.kind === this.laying?.kind) + 1) % offers.length];
    if (next) this.lay({ kind: next.kind, power: next.power, moving });
    else this.hud.toast('This round left no gems for a slate.', 'bad');
  }

  /** Makes the first special tower the selection allows, or else selects a tower that can become one. */
  private combineSelected() {
    const s = this.game.state, able = s.towers.filter((t) => recipesFor(s, t.id).length > 0);
    const tower = able.find((t) => t.id === this.selected);
    if (tower) this.send({ type: 'combine', id: tower.id, recipe: recipesFor(s, tower.id)[0] });
    else if (able.length > 0) this.select(able[0].id);
    else this.hud.toast('No recipe is complete yet.', 'bad');
  }

  private selectNext() {
    const { towers } = this.game.state;
    if (towers.length > 0) this.select(towers[(towers.findIndex((t) => t.id === this.selected) + 1) % towers.length].id);
  }

  private swapKey(t: Tower) {
    if (!t.fresh && isBuilding(this.game.state)) this.beginSwap(t.id);
  }

  private selectSlot(i: number) {
    const gem = this.game.state.towers.filter((t) => t.fresh)[i];
    if (gem) this.select(gem.id);
  }

  private escape() {
    if (this.book.isOpen()) this.book.toggle(false);
    else if (this.laying || this.swapping !== null) this.laying = this.swapping = null;
    else if (this.selected !== null || this.stone) this.select(null);
    else this.openMenu();
  }

  private refreshHover() {
    const { mouse } = this.input;
    if (mouse !== this.lastMouse) this.cursor = null;
    this.lastMouse = mouse;
    const at = this.cursor ?? (mouse ? this.view.pick(mouse.x, mouse.y) : null);
    this.hover = this.title ? null : this.hoverAt(at);
    this.showCursor(this.input.drag ?? cursorAt(this.game, this.title || this.cursor ? null : at, this.hover, this));
  }

  private hoverAt(at: Point | null): Hover | null {
    if (this.swapping !== null) return null;
    if (this.laying) return previewSlate(this.game, at, this.laying);
    const preview = previewAt(this.game, at, this.hover);
    return this.cursor ? preview ?? { ...this.cursor, ok: true, route: null } : preview;
  }

  // --- Loop ---

  /** One frame. Public so that a test can step the game while the browser holds back a covered window. */
  frame(dt: number) {
    const running = !this.paused && !pageIsOpen();
    if (running) this.advance(dt);
    this.input.forEachPan((right, down) => this.view.pan(right, down, dt));
    this.refreshHover();
    if (this.title) this.view.drift(dt);
    this.race?.update(this.game.state, dt);
    this.view.render(this.game, { dt, alpha: running ? this.debt / TICK : 0, selected: this.selected, hover: this.hover });
    this.drainEvents();
    if (!this.title) this.hud.update({ game: this.game, selected: this.selected, stone: this.stone, laying: this.laying, speed: this.bot?.speed ?? this.speed, paused: this.paused });
  }

  private advance(dt: number) {
    if (this.title || this.bot) this.letBotPlay(dt);
    this.debt += dt * (this.title ? 1 : this.bot?.speed ?? this.speed);
    while (this.debt >= TICK) {
      this.debt -= TICK;
      this.step();
    }
  }

  private step() {
    const before = this.game.state.phase, { extra } = this.game;
    this.game.tick();
    if (this.game.extra && !extra) this.extraBegins(this.game.extra);
    if (before === 'wave' && this.game.state.phase !== 'wave') { this.debt = 0; this.waveEnded(); }
  }

  private letBotPlay(dt: number) {
    this.botWait -= dt;
    const stopped = this.bot !== null && this.game.state.wave > this.bot.stopAt;
    if (this.botWait > 0 || stopped) return;
    this.botWait = this.title ? 0.5 : 0.03;
    const move = nextMove(this.game, this.bot?.style ?? 'planner');
    if (move) this.title ? this.game.dispatch(move) : this.send(move);
  }

  private extraBegins(kind: 'test' | 'packrat') {
    if (this.title) return;
    audio.play('boss');
    if (kind === 'test') this.hud.toast(`Damage test! Kill the colossus for a gold medal: ${num(this.game.wave.hp)} damage.`, 'gold');
    else this.hud.toast(`The Packrat is here! It takes ${PACKRAT.leak} from the vault each time it gets there, and comes back until it is dead.`, 'bad');
  }

  private waveEnded() {
    const s = this.game.state, over = s.phase === 'won' || s.phase === 'lost';
    if (this.title) { if (over) this.reset(autoplay(7, 'planner', 13).game); return; }
    audio.setMood('build');
    this.changed();
    if (s.endless) { remember(s); recordEndless(s); }
    if (over) { this.finish(); return; }
    const mvp = s.towers.find((t) => t.id === this.game.lastMvp);
    if (TESTS.includes(s.wave - 1)) { this.hud.toast(testLine(s), 'gold'); return; }
    this.hud.toast(`Wave ${s.wave - 1} is over.${mvp ? ` Best tower: ${TOWERS[mvp.kind].name}` : ''}`);
  }

  private finish() {
    const s = this.game.state;
    audio.play(s.phase === 'won' ? 'win' : 'lose');
    if (this.bot) return;
    if (!this.race) clearGame();
    remember(s);
    const again = () => this.play(s.daily ? dailyGame(s.daily) : freshGame(s.difficulty));
    openEnd(s, { onAgain: this.race ? undefined : again, standings: this.race?.panel.root, onMenu: () => this.showTitle(), onEndless: () => this.goEndless() });
  }

  private goEndless() {
    this.send({ type: 'endless' });
    if (this.race) this.hud.side.prepend(this.race.panel.root);
    this.hud.toast('Endless mode: every wave is tougher than the last.', 'gold');
  }

  private drainEvents() {
    const events = this.game.combat?.events;
    if (!events) return;
    if (!this.title) events.forEach((e) => this.react(e));
    events.length = 0;
  }

  private announceCoat({ coat }: Creep) {
    this.hud.toast(`The Vaultbreaker breaks free! It now wears ${ARMOR_NAMES[coat]}, weak to ${ATTACK_NAMES[matchOf(coat)!.weakest].toLowerCase()}.`, 'bad');
  }

  private sound(e: CombatEvent) {
    if (e.type === 'hit') audio.hit(e.kind, e.damage / this.game.wave.hp, e.crit);
    else if (e.type === 'death') audio.play(BIG.includes(e.creep.kind) ? 'fall' : 'death');
    else if (e.type !== 'shot') audio.play(e.type);
  }

  private react(e: CombatEvent) {
    if (e.type === 'shed') this.announceCoat(e.creep);
    if (e.type === 'leak' && e.again) this.hud.toast(`The Packrat took ${e.damage} from the vault, and is on its way again.`, 'bad');
    this.sound(e);
    if (settings.damageNumbers) this.floaters.show(e, this.view);
  }
}
