import type { Player } from '../net/messages';
import { allSeats, gemsPerRound } from '../sim/seats';
import type { GameState } from '../sim/state';
import { h } from './dom';
import { num } from './format';
import './pointers.css';
import './standings.css';

/** What each player of a team is doing. */
export function doing(s: GameState, seat: number): string {
  const { phase, go } = allSeats(s)[seat], placed = s.towers.filter((t) => t.fresh && t.owner === seat).length;
  if (phase === 'place') return `Placing, ${placed} of ${gemsPerRound(s)}`;
  if (phase === 'choose') return 'Choosing a gem';
  if (phase === 'ready') return go ? 'Ready' : 'Looking around';
  return '';
}

export interface TeamActions {
  skip(seat: number): void;
  give(seat: number, gold: number): void;
}

const GIFTS = [10, 50];
const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };

/** One player. The parts stay the same ones, because a button that is replaced under the mouse misses the click. */
class Row {
  private readonly mark = h('span', { class: 'place' });
  private readonly note = h('em', {});
  private readonly purse = h('small', {});
  private readonly gifts: { gold: number | null; button: HTMLButtonElement }[];
  private readonly giving = h('div', { class: 'gifts' });
  private readonly goOn: HTMLButtonElement;
  readonly root: HTMLElement;
  private mine = 0;

  constructor(private readonly seat: number, name: string, isYou: boolean, on: TeamActions) {
    this.gifts = [...GIFTS, null].map((gold) => ({
      gold, button: h('button', { 'aria-label': `Give ${name} ${gold ?? 'all your'} gold`, onclick: () => on.give(seat, gold ?? this.mine) }, gold === null ? 'All' : String(gold)),
    }));
    this.giving.append(h('span', {}, 'Give'), ...this.gifts.map((g) => g.button));
    this.goOn = h('button', { onclick: () => on.skip(seat) }, 'Go on without this player');
    this.root = h('li', { class: `seat-${seat}${isYou ? ' you' : ''}` }, this.mark, h('b', {}, name), this.note, this.purse, !isYou && this.giving, this.goOn);
  }

  update(s: GameState, { here, left }: Player) {
    const { gold, level, go } = allSeats(s)[this.seat], task = doing(s, this.seat);
    this.mine = s.gold;
    write(this.mark, here && task === 'Ready' ? '✓' : '');
    write(this.note, here ? task : 'Away');
    write(this.purse, `${num(gold)} gold · odds ${level}`);
    for (const g of this.gifts) g.button.disabled = s.gold < Math.max(1, g.gold ?? 1);
    this.goOn.hidden = here || go || s.phase === 'wave';
    if (left) this.retire();
  }

  private retire() {
    this.root.classList.add('gone');
    write(this.note, 'Left');
    write(this.purse, '');
    this.giving.hidden = this.goOn.hidden = true;
  }
}

/** Who plays along, what they have, and who the wave is waiting for. */
export class TeamPanel {
  private readonly list = h('ol', {});
  private readonly offline = h('p', { class: 'bad' }, 'Connection lost. Trying to get back in.');
  readonly root = h('aside', { class: 'standings panel team', 'aria-label': 'Team' }, h('h3', {}, 'Team'), this.list, this.offline);
  private readonly rows: Row[];

  constructor(players: readonly Player[], you: number, on: TeamActions) {
    this.rows = players.map((p) => new Row(p.seat, p.name, p.seat === you, on));
    this.list.append(...this.rows.map((r) => r.root));
  }

  update(s: GameState, players: readonly Player[], online: boolean) {
    this.rows.forEach((row, i) => row.update(s, players[i]));
    this.offline.hidden = online;
  }
}
