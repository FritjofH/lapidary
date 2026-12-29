import { audio } from './audio';
import { dailyGame } from './daily';
import { FrameWatch } from './frameWatch';
import { Input, type Position } from './input';
import type { KeyAction } from './keys';
import { ARMOR_NAMES, ATTACK_NAMES, matchOf } from './data/armor';
import { GEMS_PER_ROUND, medalFor, MEDALS, SIZE, TESTS, TICK, type Point } from './data/balance';
import type { Difficulty } from './data/difficulty';
import { SLATES } from './data/slates';
import { RECIPES, TOWERS } from './data/towers';
import { PACKRAT, type CreepKind } from './data/waves';
import { RELICS } from './data/relics';
import { modeOf, type Mode } from './mode';
import { foeAt } from './foe';
import { beginGuide, endGuide, goodCells, GUIDED, guideIsOn, hintFor, isNewHere } from './guide';
import { Pacer, rateFor } from './pacer';
import { aimLay, aimSwap, contentAt, cursorAt, previewAt, previewSlate, type Hover, type Laying } from './preview';
import { Coop, type Pace } from './coop';
import { Race } from './race';
import { Link, relayAddress } from './net/link';
import { PROTOCOL } from './net/messages';
import type { Entry } from './net/scores';
import { sendIn, sendUnsent } from './net/toplist';
import { Recorder } from './tape';
import { openToplist } from './ui/toplistPage';
import { myName, seatHere } from './net/me';
import { View } from './render/view';
import { remember } from './history';
import { clearGame, loadGame, recordEndless } from './save';
import { changeSettings, onSettings, settings } from './settings';
import { autoplay } from './sim/autoplay';
import { nextMove, type BotStyle } from './sim/bot';
import type { CombatEvent, Creep } from './sim/combat';
import { Game, type Command } from './sim/game';
import { recipesFor } from './sim/recipes';
import { perksOf } from './sim/relics';
import { ownGems } from './sim/seats';
import { slateOffers } from './sim/slates';
import { isBuilding, mergeResult } from './sim/round';
import { STONE, type GameState, type Tower } from './sim/state';
import { openBestiary } from './ui/bestiaryPage';
import { boardCursor, installCursors, type CursorKind } from './ui/cursors';
import { h, pageIsOpen } from './ui/dom';
import { openDaily } from './ui/dailyPage';
import { openEnd } from './ui/endPage';
import { Floaters } from './ui/floaters';
import { openHelp } from './ui/helpPage';
import { num } from './ui/format';
import { openPingMenu } from './ui/pingMenu';
import { GuidePanel } from './ui/guidePanel';
import { Hud } from './ui/hud';
import { openNewGame } from './ui/newGamePage';
import { createRecipeBook } from './ui/recipeBook';
import { discover, markedRecipe, markRecipe, plannedTowers } from './ui/recipeModel';
import { invitedTo, openTogether } from './ui/roomPage';
import { openSettings } from './ui/settingsPage';
import { openStats } from './ui/statsPage';

const SPEEDS = [1, 2, 4];
const COMMAND_SOUND = { place: 'place', undo: 'place', keep: 'keep', merge: 'merge', combine: 'special', removeStone: 'place', upgradeOdds: 'level', startWave: 'wave', wish: 'level', downgrade: 'place', repair: 'mend', swap: 'place', endless: 'wave', slate: 'place', moveSlate: 'place', relic: 'level', give: 'keep', raid: 'special', raided: 'boss' } as const;

const anyNumber = () => (Math.random() * 2 ** 32) >>> 0;
const freshGame = (mode: Mode, difficulty: Difficulty) => (mode === 'classic' ? Game.begin(anyNumber(), difficulty) : Game.expedition(anyNumber(), difficulty, anyNumber()));

/** New gems on a board that the player knows by now. */
function sameBoard({ difficulty, expedition }: GameState): Game {
  const game = Game.expedition(anyNumber(), difficulty, expedition!.board);
  game.state.expedition!.known = true;
  return game;
}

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
  private coop: Coop | null = null;
  /** Stores the game and its moves. Null for a bot, and for a game together, which lives with the relay. */
  private recorder: Recorder | null = null;
  private closeEnd: (() => void) | null = null;
  private selected: number | null = null;
  /** The creature that the panel is about. */
  private foe: Creep | null = null;
  private readonly guide = new GuidePanel(() => { endGuide(); this.guide.update(null); });
  private marks: { round: string; cells: Point[] } = { round: '', cells: [] };
  private stone: Point | null = null;
  private hover: Hover | null = null;
  /** The slate that the next click lays down. */
  laying: Laying | null = null;
  /** Towers that the marked recipe is about. */
  private planned: ReadonlySet<number> = new Set();
  /** The tower that trades places with the next one clicked. */
  swapping: number | null = null;
  private readonly input: Input;
  private readonly showCursor;
  /** The cell steered with the arrow keys; moving the mouse takes over again. */
  private cursor: Point | null = null;
  private lastMouse: Position | null = null;
  /** Where a finger was last, for teammates to see. */
  private tapped: Point | null = null;
  private readonly smooth = new FrameWatch(() => this.view.lowerResolution(), () => this.view.undoLowerResolution());
  private readonly pacer = new Pacer();
  private speed = 1;
  private paused = false;
  private debt = 0;
  /** How far the picture is between two ticks. */
  private alpha = 0;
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
      lay: (laying) => this.lay(laying), swap: (id) => this.beginSwap(id), marked: () => this.refresh(),
    });
    this.book = createRecipeBook({ state: () => this.game.state, onSelect: (id) => this.select(id), onMark: () => this.refresh() });
    this.input = new Input(canvas, {
      active: () => this.title === null, tap: (at) => this.click(at), hold: (at) => this.openPing(at), action: (action) => this.actions[action](), slot: (i) => this.selectSlot(i), gesture: () => audio.unlock(),
    });
    onSettings((s) => this.view.apply(s));
    this.view.apply(settings);
  }

  start(bot: BotOptions | null) {
    if (bot) {
      this.bot = bot;
      this.play(new Game(bot.seed), null);
    } else {
      void sendUnsent();
      this.showTitle();
      this.followInvitation();
    }
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const limit = this.rate();
      if (!this.pacer.due(now, limit)) return;
      // A picture that waits for its turn says nothing about how fast the graphics card is.
      if (limit >= 60) this.smooth.add(now - this.last);
      this.frame(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
    };
    requestAnimationFrame(loop);
  }

  private rate() {
    return rateFor(settings.rate, {
      wave: !this.title && this.game.state.phase === 'wave', stopped: this.pace.paused || pageIsOpen(),
      focused: document.hasFocus(), sinceInput: (performance.now() - this.input.usedAt) / 1000,
    });
  }

  // --- Screens ---

  showTitle() {
    this.leaveRoom();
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
        saved && item(`Continue at wave ${saved.wave}`, () => this.resume(Game.load(saved)), true),
        item('New game', () => this.newGame(saved !== null), !saved),
        relayAddress() !== '' && item('Play together', () => this.openTogether(null)),
        relayAddress() !== '' && item('Toplist', () => openToplist()),
        item('Daily game', () => openDaily({ hasSave: saved !== null, onStart: (game) => this.startFresh(game) })),
        item('How to play', () => openHelp(() => this.newGame(saved !== null, true))),
        h('div', { class: 'pair' }, item('Bestiary', () => openBestiary()), item('Statistics', () => openStats())),
        item('Settings', () => openSettings())));
    this.ui.append(this.title);
  }

  private leaveRoom() {
    this.race?.leave();
    this.coop?.leave();
    this.race = this.coop = null;
  }

  private openTogether(code: string | null) { openTogether({ code, onStart: (link) => this.enterRoom(link) }); }

  /** Opened with the code of a room in the address: back into a game that runs, or to the door of a new one. */
  private followInvitation() {
    const code = invitedTo();
    if (code === null || relayAddress() === '') return;
    if (seatHere(code) === null) { this.openTogether(code); return; }
    Link.join(code, myName()).then((link) => {
      if (link.room!.started) { this.enterRoom(link); return; }
      link.close();
      this.openTogether(code);
    }, () => this.openTogether(code));
  }

  private enterRoom(link: Link) {
    if (link.room!.mode === 'coop') this.startCoop(link);
    else this.startRace(link);
  }

  private startCoop(link: Link) {
    this.coop = new Coop(link, {
      fresh: (game) => this.play(game, null), tick: () => this.step(), mine: (c, error) => this.carriedOut(c, error),
      theirs: (c, news) => this.othersMoved(c, news), pinged: () => audio.play('ping'), say: (text, tone) => this.hud.toast(text, tone),
    });
    this.coop.advance(0);
  }

  private startRace(link: Link) {
    const race = new Race(link, { state: () => this.game.state, carryOut: (c) => this.happened(c), say: (text, tone) => this.hud.toast(text, tone) });
    const game = race.game(), isNew = game.state.towers.length === 0;
    this.race = race;
    this.play(game, isNew ? Recorder.fresh(race.slot) : Recorder.resume(race.slot, game));
    this.hud.side.prepend(race.panel.root);
  }

  private startFresh(game: Game) { this.play(game, Recorder.fresh('')); }

  private resume(game: Game) { this.play(game, Recorder.resume('', game)); }

  private newGame(hasSave: boolean, guided = !hasSave && isNewHere()) {
    openNewGame({ hasSave, guided, onStart: (mode, difficulty) => {
      if (!guided) endGuide();
      else if (mode === 'classic') beginGuide();
      this.startFresh(freshGame(mode, difficulty));
    } });
  }

  private play(game: Game, recorder: Recorder | null) {
    this.title?.remove();
    this.title = null;
    this.reset(game);
    this.recorder = recorder;
    // A plan belongs to one game.
    if (game.state.towers.length === 0) markRecipe(null);
    this.ui.append(this.floaters.root, this.hud.root, this.book.root);
    if (this.coop) { this.hud.side.prepend(this.coop.panel.root); this.floaters.root.after(this.coop.pointers.root, this.coop.pings.root); }
    this.hud.side.prepend(this.guide.root);
    this.view.resetCamera();
    audio.setMood('build');
    this.changed();
  }

  private reset(game: Game) {
    this.game = game;
    this.recorder = null;
    this.selected = this.foe = this.stone = this.hover = this.cursor = this.laying = this.swapping = null;
    this.debt = 0;
    this.paused = false;
    this.view.clear();
  }

  private openMenu() {
    audio.play('click');
    openSettings({ onAbandon: () => this.abandon() });
  }

  /** A game that got somewhere counts for the wave it reached. */
  private abandon() {
    const entry = this.game.state.wave > 1 ? this.entry() : null;
    if (!this.race && !this.coop) clearGame();
    this.leave();
    const { title } = this;
    if (entry) void sendIn(entry).then((text) => title?.append(h('p', { class: 'notice', role: 'status' }, text)));
  }

  /** Back to the title, closing whatever page is open. */
  private leave() {
    document.querySelectorAll<HTMLButtonElement>('.page header button').forEach((b) => b.click());
    if (!this.title) this.showTitle();
  }

  // --- Commands ---

  send(c: Command) {
    if (this.coop) this.coop.move(c);
    else {
      const error = this.game.dispatch(c);
      if (!error) this.recorder?.move(c);
      this.carriedOut(c, error);
    }
  }

  /** Shows what came of a move of this player. */
  private carriedOut(c: Command, error: string | null) {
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

  /** Something that the relay decided, and not a click of this player: whatever they were about to do goes on. */
  private happened(c: Command) {
    this.game.dispatch(c);
    this.recorder?.move(c);
    this.recorder?.save(this.game);
    this.announce(c);
    this.refresh();
  }

  private othersMoved(c: Command | null, news: string | null) {
    if (c) this.announce(c);
    if (news) this.hud.toast(news, c?.type === 'combine' ? 'gold' : 'plain');
    this.refresh();
  }

  private announce(c: Command) {
    if (c.type === 'startWave') { this.announceWave(); return; }
    audio.play(COMMAND_SOUND[c.type]);
    if (c.type === 'endless') this.closeEnd?.();
    if (c.type === 'combine') this.celebrate(RECIPES[c.recipe].out);
    if (c.type === 'relic') this.hud.toast(`${RELICS[c.relic].name} is yours`, 'gold');
    if (c.type === 'swap') this.hud.toast('The towers traded places.');
  }

  /** In a game together the first ones to be ready only say so. */
  private announceWave() {
    if (this.game.state.phase !== 'wave') { audio.play('click'); return; }
    audio.play(BIG.includes(this.game.wave.kind) ? 'boss' : COMMAND_SOUND.startWave);
    audio.setMood('fight');
  }

  private shouldAutoStart(c: Command) {
    const chose = c.type === 'keep' || c.type === 'merge';
    return chose && settings.autoStart && this.bot === null;
  }

  private celebrate(kind: string) {
    const recipe = markedRecipe();
    if (recipe !== null && RECIPES[recipe].out === kind) markRecipe(null);
    discover(kind);
    this.hud.toast(`${TOWERS[kind].name} made`, 'gold');
  }

  private changed() {
    this.laying = this.swapping = null;
    this.recorder?.save(this.game);
    this.refresh();
  }

  private refresh() {
    const { towers, slates } = this.game.state;
    if (!towers.some((t) => t.id === this.swapping)) this.swapping = null;
    if (![...towers, ...slates].some((t) => t.id === this.selected)) this.selected = null;
    this.planned = plannedTowers(this.game.state);
    this.refreshHover();
    this.book.refresh();
  }

  private select(id: number | null) {
    this.selected = id;
    this.stone = this.foe = null;
  }

  private selectFoe(creep: Creep) {
    this.select(null);
    this.foe = creep;
  }

  private get creeps(): readonly Creep[] {
    const { state, combat } = this.game;
    return state.phase === 'wave' && combat ? combat.creeps.filter((c) => !c.gone) : [];
  }

  private foeUnder(at: Position, cell: Point | null): Creep | null {
    if (this.creeps.length === 0) return null;
    return foeAt(this.view.spotsOf(this.creeps, this.alpha), at, cell !== null && contentAt(this.game.state, cell) > 0);
  }

  private get pace(): Pace {
    if (this.coop) return { speed: this.coop.speed, paused: this.coop.paused };
    return { speed: this.bot?.speed ?? this.speed, paused: this.paused };
  }
  private setPace({ speed, paused }: Pace) {
    if (this.coop) this.coop.setPace({ speed, paused });
    else [this.speed, this.paused] = [speed, paused];
  }
  private nextSpeed() { this.setPace({ ...this.pace, speed: SPEEDS[(SPEEDS.indexOf(this.pace.speed) + 1) % SPEEDS.length] }); }
  private togglePause() { this.setPace({ ...this.pace, paused: !this.pace.paused }); }

  // --- Input ---

  private click(at: Position) {
    this.cursor = null;
    this.tapped = this.input.mouse ? null : this.view.groundAt(at.x, at.y);
    const cell = this.view.pick(at.x, at.y), foe = this.foeUnder(at, cell);
    if (foe) this.selectFoe(foe);
    else this.useCell(cell);
  }

  private beginSwap(id: number) {
    Object.assign(this, aimSwap(this, id));
    if (this.swapping !== null) this.hud.toast('Click the tower to trade places with.');
  }

  private lay(next: Laying) {
    Object.assign(this, aimLay(this, next));
    if (this.laying) this.hud.toast(`Click the path to lay the ${SLATES[next.kind].name}.`);
  }

  private layAt(cell: Point, { kind, moving }: Laying) {
    this.send(moving ? { type: 'moveSlate', id: moving.id, ...cell } : { type: 'slate', slate: kind, ...cell });
  }

  private swapWith(other: number, id: number) {
    if (other === id) this.swapping = null;
    else this.send({ type: 'swap', id, other });
  }

  /** Selects what stands on a cell, or places a gem there. */
  private useCell(cell: Point | null) {
    if (cell && this.swapping !== null) { this.swapWith(contentAt(this.game.state, cell), this.swapping); return; }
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
    remove: () => this.send(this.stone ? { type: 'removeStone', ...this.stone } : { type: 'undo' }),
    next: () => this.selectNext(),
    foe: () => this.selectNextFoe(),
    ping: () => this.pingKey(), raid: () => this.raidKey(),
    speed: () => this.nextSpeed(), pause: () => this.togglePause(),
    book: () => this.book.toggle(), help: () => { openHelp(); },
    turnLeft: () => this.view.orbit(-0.12, 1), turnRight: () => this.view.orbit(0.12, 1),
    zoomIn: () => this.view.orbit(0, 0.9), zoomOut: () => this.view.orbit(0, 1 / 0.9), home: () => this.view.resetCamera(),
    meter: () => changeSettings({ meter: !settings.meter }),
    waveInfo: () => changeSettings({ waveInfo: !settings.waveInfo }),
    mute: () => { changeSettings({ muted: !settings.muted }); this.hud.toast(settings.muted ? 'Sound off' : 'Sound on'); },
    back: () => this.escape(),
  };

  /** Tells the team something about a place on the screen. */
  private openPing(at: Position) {
    const { coop } = this, spot = this.view.groundAt(at.x, at.y);
    if (coop && spot) openPingMenu(at, (kind) => coop.ping(spot, kind));
  }

  private pingKey() {
    const at = this.cursor ? this.view.toScreen(this.cursor.x, this.cursor.y) : this.input.mouse;
    if (!this.coop) this.hud.toast('Pings are for games together.', 'bad');
    else if (at) this.openPing(at);
    else this.hud.toast('Point at a place on the board first.', 'bad');
  }

  private raidKey() {
    const attacks = this.race?.attacks, problem = attacks ? attacks.panel.focusNext() : 'There are no attacks in this game.';
    if (problem) this.hud.toast(problem, 'bad');
  }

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

  private selectNextFoe() {
    const { creeps } = this;
    if (creeps.length > 0) this.selectFoe(creeps[(this.foe ? creeps.indexOf(this.foe) + 1 : 0) % creeps.length]);
    else this.hud.toast('No creature is out there now.', 'bad');
  }

  private swapKey(t: Tower) {
    if (!perksOf(this.game.state).swap) { this.hud.toast('A relic keeps your towers where they are.', 'bad'); return; }
    if (!t.fresh && isBuilding(this.game.state)) this.beginSwap(t.id);
  }

  private selectSlot(i: number) {
    if (this.game.state.expedition?.offer) { this.hud.pointAtRelic(i); return; }
    const gem = ownGems(this.game.state)[i];
    if (gem) this.select(gem.id);
  }

  private escape() {
    if (this.book.isOpen()) this.book.toggle(false);
    else if (this.laying || this.swapping !== null) this.laying = this.swapping = null;
    else if (this.selected !== null || this.stone || this.foe) this.select(null);
    else this.openMenu();
  }

  private refreshHover() {
    const { mouse } = this.input;
    if (mouse !== this.lastMouse) this.cursor = null;
    this.lastMouse = mouse;
    const at = this.cursor ?? (mouse ? this.view.pick(mouse.x, mouse.y) : null);
    this.hover = this.title ? null : this.hoverAt(at);
    this.showCursor(this.input.drag ?? this.cursorOver(this.title || this.cursor ? null : at));
  }

  private cursorOver(cell: Point | null): CursorKind {
    const { mouse } = this.input;
    return cell && mouse && this.foeUnder(mouse, cell) ? 'use' : cursorAt(this.game, cell, this.hover, this);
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
    this.alpha = this.coop ? this.together(this.coop, dt) : this.alone(dt);
    if (this.foe && !this.creeps.includes(this.foe)) this.foe = null;
    this.showHint();
    this.input.forEachPan((right, down) => this.view.pan(right, down, dt));
    this.refreshHover();
    if (this.title) this.view.drift(dt);
    this.race?.update(this.game.state, dt);
    this.view.render(this.game, { dt, alpha: this.alpha, selected: this.selected, foe: this.foe, hover: this.hover, marks: this.marks.cells, planned: this.planned });
    this.drainEvents();
    if (!this.title) this.hud.update({ game: this.game, selected: this.selected, foe: this.foe, stone: this.stone, laying: this.laying, swapping: this.swapping, speed: this.pace.speed, paused: this.pace.paused });
  }

  /** The hints are about a game alone, and not about the one that plays itself behind the title. */
  private get guided() { return guideIsOn() && !this.game.state.expedition && [this.title, this.bot, this.race, this.coop].every((o) => o === null); }

  private showHint() {
    const s = this.game.state, { guided } = this, hint = guided ? hintFor(s) : null;
    this.guide.update(hint);
    const round = hint && s.phase === 'place' ? `${s.seed} ${s.wave} ${s.towers.length}` : '';
    if (round !== this.marks.round) {
      this.marks = { round, cells: round ? goodCells(s) : [] };
      this.showMarks();
    }
    if (guided && s.wave > GUIDED + 1) endGuide();
  }

  /** On a phone the marks can be off screen, or under a panel. The camera moves only as a round begins. */
  private showMarks() {
    const { cells } = this.marks;
    if (cells.length < GEMS_PER_ROUND[0]) return;
    const hidden = cells.some((c) => {
      const { x, y } = this.view.toScreen(c.x, c.y);
      return document.elementFromPoint(x, y) !== this.view.renderer.domElement;
    });
    if (hidden) this.view.goTowards(cells[0]);
  }

  /** Both return how far the picture is between two ticks. An open page stops only a game alone. */
  private alone(dt: number) {
    if (this.paused || pageIsOpen()) return 0;
    this.advance(dt);
    return this.debt / TICK;
  }
  private together(coop: Coop, dt: number) {
    coop.advance(dt);
    const { mouse } = this.input;
    coop.point(mouse ? this.view.groundAt(mouse.x, mouse.y) : this.tapped, dt, (x, y) => this.view.toScreen(x, y));
    return coop.paused ? 0 : coop.alpha;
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
    if (before === 'wave') this.recorder?.tick();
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
    if (s.endless && !this.coop) { remember(s); recordEndless(s); }
    if (over) { this.finish(); return; }
    const mvp = s.towers.find((t) => t.id === this.game.lastMvp);
    if (TESTS.includes(s.wave - 1)) { this.hud.toast(testLine(s), 'gold'); return; }
    this.hud.toast(`Wave ${s.wave - 1} is over.${mvp ? ` Best tower: ${TOWERS[mvp.kind].name}` : ''}`);
  }

  private finish() {
    const s = this.game.state;
    audio.play(s.phase === 'won' ? 'win' : 'lose');
    if (this.bot) return;
    this.record(s);
    const again = () => this.startFresh(s.daily ? dailyGame(s.daily) : freshGame(modeOf(s), s.difficulty));
    this.closeEnd = openEnd(s, { toplist: this.toplistNews(), onAgain: this.race || this.coop ? undefined : again, onSameBoard: s.expedition && (() => this.startFresh(sameBoard(s))), standings: this.race?.panel.root, onMenu: () => this.showTitle(), onEndless: () => this.goEndless() });
  }

  private toplistNews(): Promise<string> | undefined {
    if (this.race?.attacks) return Promise.resolve('Races with attacks are not on the toplist.');
    if (this.game.state.expedition?.known) return Promise.resolve('You knew this board already, so this game is not on the toplist.');
    const entry = this.entry();
    return entry ? sendIn(entry) : undefined;
  }

  /** What to send to the toplist, or null when the moves of this game are not known. */
  private entry(): Entry | null {
    const v = PROTOCOL, tape = this.recorder?.tape;
    if (this.coop) return { v, kind: 'coop', code: this.coop.link.code, key: this.coop.link.key };
    if (!tape) return null;
    if (this.race) return this.race.entry(tape);
    const { seed, difficulty, daily, expedition } = this.game.state, name = myName();
    if (expedition) return expedition.known ? null : { v, kind: 'expedition', name, seed, difficulty, board: expedition.board, tape };
    return daily ? { v, kind: 'daily', name, day: daily, tape } : { v, kind: 'solo', name, seed, difficulty, tape };
  }

  /** Statistics are about what a player did alone. */
  private record(s: GameState) {
    if (this.coop) return;
    if (!this.race) clearGame();
    remember(s);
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
