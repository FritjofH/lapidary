import { Reporter } from './net/race';
import type { Link } from './net/link';
import { forgetSeat } from './net/me';
import { clearGame, loadGame, saveGame, type Slot } from './save';
import { Game } from './sim/game';
import type { GameState } from './sim/state';
import { leaveAddress } from './ui/roomPage';
import { Standings } from './ui/standings';

/** One player's side of a race: an ordinary game with the seed of the room, and news to and from the others. */
export class Race {
  readonly panel = new Standings();
  private readonly reporter: Reporter;
  private readonly slot: Slot;

  constructor(private readonly link: Link) {
    this.slot = `race.${link.code}`;
    this.reporter = new Reporter(link);
    link.listener = { room: () => this.show(), online: () => { this.reporter.forget(); this.show(); } };
    this.show();
  }

  /** The game as it was before a reload, or a new one. */
  game(): Game {
    const { seed, difficulty } = this.link.room!, saved = loadGame(this.slot);
    return saved?.seed === seed ? Game.load(saved) : Game.begin(seed, difficulty);
  }

  save(state: GameState) { saveGame(state, this.slot); }
  update(state: GameState, dt: number) { this.reporter.update(state, dt); }

  leave() {
    this.link.send({ t: 'leave' });
    this.link.close();
    clearGame(this.slot);
    forgetSeat(this.link.code);
    leaveAddress();
    this.panel.root.remove();
  }

  private show() { this.panel.update(this.link.room!.players, this.link.you, this.link.online); }
}
