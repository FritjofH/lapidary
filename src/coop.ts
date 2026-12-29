import type { Link } from './net/link';
import { Lockstep } from './net/lockstep';
import { sayWhatHappened } from './net/news';
import { Game, type Command } from './sim/game';
import { leaveRoom } from './ui/roomPage';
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
  say(text: string, tone?: 'bad'): void;
}

/** One player's side of a game together. */
export class Coop {
  readonly panel: TeamPanel;
  private readonly copy: Lockstep;
  private shown: Game | null = null;

  constructor(readonly link: Link, private readonly on: CoopActions) {
    const { seed, difficulty, players } = link.room!;
    this.panel = new TeamPanel((seat) => link.send({ t: 'skip', seat }));
    this.copy = new Lockstep(() => Game.together(seed, difficulty, players.length, link.you), {
      moved: (seat, c, error, quiet) => { if (!quiet) this.moved(seat, c, error); },
      tick: (game, quiet) => this.tick(game, quiet),
      send: (m) => link.send(m),
    });
    link.progress = () => this.copy.progress;
    link.listener = {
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
    this.panel.update(this.copy.game.state, this.link.room!.players, this.link);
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

  private moved(seat: number, c: Command | null, error: string | null) {
    if (c && seat === this.link.you) this.on.mine(c, error);
    else if (!error) this.on.theirs(c, sayWhatHappened(this.link.room!.players[seat].name, c));
  }

  leave() {
    leaveRoom(this.link);
    this.panel.root.remove();
  }
}
