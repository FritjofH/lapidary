import type { PackId } from './data/raids';
import type { Link } from './net/link';
import type { Stamped } from './net/messages';
import { attackOf } from './net/raid';
import type { Command } from './sim/game';
import type { GameState } from './sim/state';
import { packName, RaidPanel } from './ui/raidPanel';

export interface AttackActions {
  /** The game of this player, as it is now. */
  state(): GameState;
  /** Something happens in it that the relay decided. */
  carryOut(c: Command): void;
  say(text: string, tone?: 'bad'): void;
}

/** The attacks of a race. The relay puts them in order, and every game takes in the ones that concern it, each once. */
export class Attacks {
  readonly panel: RaidPanel;
  /** All of them, from the first. */
  private readonly log: Stamped[] = [];

  constructor(private readonly link: Pick<Link, 'send' | 'again' | 'room' | 'you' | 'progress'>, private readonly on: AttackActions) {
    this.panel = new RaidPanel(link.room!.players, link.you, (to, pack) => this.send(to, pack));
    link.progress = () => ({ moves: this.log.length, tick: 0 });
  }

  hear(list: readonly Stamped[]) {
    for (const m of list) {
      if (m.n > this.log.length) { this.link.again(); return; }
      if (m.n < this.log.length) continue;
      this.log.push(m);
      if (m.n >= (this.on.state().raids?.heard ?? 0)) this.take(m);
    }
  }

  private take(m: Stamped) {
    const { to, pack, wave } = attackOf(m), { you, room } = this.link, { n, seat: from } = m;
    if (from === you) this.on.carryOut({ type: 'raid', n, pack });
    if (to !== you) return;
    this.on.carryOut({ type: 'raided', n, from, pack, wave });
    this.on.say(`${room!.players[from].name} sends you ${packName(pack)} with wave ${wave}.`, 'bad');
  }

  /** Paid for only when the relay has let it through. */
  private send(to: number, pack: PackId) {
    if (!this.link.send({ t: 'raid', to, pack })) this.on.say('No connection. Trying to get back in.', 'bad');
  }

  update() { this.panel.update({ state: this.on.state(), players: this.link.room!.players, attacks: this.log }); }
}
