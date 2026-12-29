import { Attacks, type AttackActions } from './attacks';
import { PROTOCOL, type Player, type RoomInfo } from './net/messages';
import type { Entry, Tape } from './net/scores';
import { comings } from './net/news';
import { raceOver, Reporter } from './net/race';
import type { Link } from './net/link';
import { clearGame, loadGame, type Slot } from './save';
import { Game } from './sim/game';
import type { GameState } from './sim/state';
import { leaveRoom } from './ui/roomPage';
import { Standings } from './ui/standings';

/** One player's side of a race: an ordinary game with the seed of the room, and news to and from the others. */
export class Race {
  readonly panel = new Standings();
  /** Null in a plain race. */
  readonly attacks: Attacks | null;
  private readonly reporter: Reporter;
  readonly slot: Slot;
  private players: readonly Player[];

  constructor(readonly link: Link, private readonly on: AttackActions) {
    this.players = link.room!.players;
    this.slot = `race.${link.code}`;
    this.reporter = new Reporter(link);
    this.attacks = link.room!.attacks ? new Attacks(link, on) : null;
    if (this.attacks) this.panel.root.append(this.attacks.panel.root);
    link.listener = { room: (room) => { this.look(room); this.show(); }, online: () => { this.reporter.forget(); this.show(); }, moves: (list) => this.attacks?.hear(list) };
    this.show();
  }

  /** The game as it was before a reload, or a new one. */
  game(): Game {
    const { seed, difficulty } = this.link.room!, saved = loadGame(this.slot);
    return saved?.seed === seed ? Game.load(saved) : Game.begin(seed, difficulty);
  }

  update(state: GameState, dt: number) {
    this.reporter.update(state, dt);
    this.attacks?.update();
  }

  /** What to send to the toplist. A race with attacks is not about how well somebody builds. */
  entry(tape: Tape): Entry | null {
    const { code, key } = this.link;
    return this.attacks ? null : { v: PROTOCOL, kind: 'vs', code, key, tape };
  }

  leave() {
    leaveRoom(this.link);
    clearGame(this.slot);
    this.panel.root.remove();
  }

  private look({ players }: RoomInfo) {
    if (!raceOver(this.players)) for (const { line, kind } of comings(this.players, players, this.link.you)) this.on.say(line, kind === 'back' ? undefined : 'bad');
    this.players = players;
  }

  private show() { this.panel.update(this.link.room!.players, this.link.you, this.link.online); }
}
