import type { Link } from './net/link';
import { Lockstep, type Absence } from './net/lockstep';
import type { PingKind, Player, RoomInfo, Spot } from './net/messages';
import { comings, sayWhatHappened } from './net/news';
import { PointerReporter } from './net/pointer';
import { settings } from './settings';
import { Game, type Command } from './sim/game';
import { leaveRoom } from './ui/roomPage';
import { Pings } from './ui/pings';
import { Pointers } from './ui/pointers';
import { TeamPanel } from './ui/teamPanel';

export interface Pace { speed: number; paused: boolean }

export interface CoopActions {
  /** The game was built, or built again from its moves. */
  fresh(game: Game): void;
  /** One tick for everybody to see and hear. */
  tick(): void;
  /** This player's own move was carried out, or refused. */
  mine(c: Command, error: string | null): void;
  /** Somebody else's move was carried out. `news` is a line about it, when it matters to all. */
  theirs(c: Command | null, news: string | null): void;
  /** Somebody pointed something out. */
  pinged(): void;
  say(text: string, tone?: 'bad'): void;
}

/** Milliseconds between two pings of one player. The relay allows no more either. */
const PING_EVERY = 1000;

/** One player's side of a game together. */
export class Coop {
  readonly panel: TeamPanel;
  readonly pointers = new Pointers();
  readonly pings = new Pings();
  private pinged = -Infinity;
  private readonly reporter: PointerReporter;
  private players: readonly Player[];
  private readonly copy: Lockstep;
  private shown: Game | null = null;

  constructor(readonly link: Link, private readonly on: CoopActions) {
    const { seed, difficulty, players } = link.room!;
    this.players = players;
    this.panel = new TeamPanel(players, link.you, { skip: (seat) => this.send({ t: 'skip', seat }), give: (seat, gold) => this.move({ type: 'give', seat, gold }) });
    this.reporter = new PointerReporter((m) => link.send(m));
    this.copy = new Lockstep(() => Game.together(seed, difficulty, players.length, link.you), {
      moved: (seat, c, error, quiet) => { if (!quiet) this.moved(seat, c, error); },
      tick: (game, quiet) => this.tick(game, quiet),
      send: (m) => link.send(m),
    });
    link.progress = () => this.copy.progress;
    link.listener = {
      room: (room) => this.look(room),
      point: (seat, at) => this.pointers.hear(seat, at, this.players[seat].name),
      ping: (seat, at, kind) => this.showPing(seat, at, kind),
      moves: (list, tick) => { if (!this.copy.hear(list, tick)) link.again(); this.hurry(); },
      tick: (tick) => { this.copy.clock(tick); this.hurry(); },
      again: () => { this.copy.rebuild(); on.say('Your game was out of step, and has been put right.'); },
    };
  }

  get speed() { return this.link.room!.speed; }
  get paused() { return this.link.room!.paused; }
  get alpha() { return this.copy.alpha; }

  setPace(pace: Pace) { this.send({ t: 'pace', ...pace }); }
  move(c: Command) { this.send({ t: 'move', move: c }); }
  private send(m: Parameters<Link['send']>[0]) { if (!this.link.send(m)) this.on.say('No connection. Trying to get back in.', 'bad'); }

  /** One frame. */
  advance(dt: number) {
    this.copy.advance(dt, this.speed);
    this.show();
    this.panel.update(this.copy.game.state, this.players, this.link.online);
  }

  /** Shows where the others point, and tells them about this player. */
  point(at: { x: number; y: number } | null, dt: number, toScreen: (x: number, y: number) => { x: number; y: number }) {
    if (this.players.some((p) => p.here && p.seat !== this.link.you)) this.reporter.update(at, dt);
    this.pointers.update(dt, toScreen, settings.pointers);
    this.pings.update(dt, toScreen, settings.pointers);
  }

  /** Says something about a place, at most once a second. */
  ping({ x, y }: { x: number; y: number }, kind: PingKind) {
    const now = performance.now(), at: Spot = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    if (now - this.pinged < PING_EVERY) return;
    this.pinged = now;
    this.send({ t: 'ping', at, kind });
    this.showPing(this.link.you, at, kind);
  }

  private showPing(seat: number, at: Spot, kind: PingKind) {
    this.pings.show(seat, at, this.players[seat].name, kind);
    if (settings.pointers) this.on.pinged();
  }

  private look({ players }: RoomInfo) {
    // Leaving for good is a move of the game, which says so itself.
    for (const { line, kind } of comings(this.players, players, this.link.you)) if (kind !== 'left') this.on.say(line, kind === 'away' ? 'bad' : undefined);
    this.players = players;
    this.pointers.keep(players);
  }

  /** The browser draws no frames for a hidden window, but the others still wait for this copy. */
  private hurry() {
    if (!document.hidden) return;
    this.show();
    this.copy.catchUp();
  }

  private show() {
    if (this.shown === this.copy.game) return;
    this.shown = this.copy.game;
    this.on.fresh(this.shown);
  }

  private tick(game: Game, quiet: boolean) {
    if (!quiet) { this.on.tick(); return; }
    game.tick();
    if (game.combat) game.combat.events.length = 0;
  }

  private moved(seat: number, c: Command | Absence, error: string | null) {
    const move = typeof c === 'string' ? null : c;
    if (move && seat === this.link.you) this.on.mine(move, error);
    else if (!error) this.on.theirs(move, sayWhatHappened(this.players, this.link.you, seat, c));
  }

  leave() {
    leaveRoom(this.link);
    this.panel.root.remove();
    this.pointers.root.remove();
    this.pings.root.remove();
  }
}
