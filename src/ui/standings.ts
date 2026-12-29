import type { Player } from '../net/messages';
import { raceOver, standings } from '../net/race';
import { h } from './dom';
import { num, short } from './format';
import './standings.css';

const STATE = { playing: '', won: 'Won', lost: 'Out' };

function row(p: Player, place: number, you: number) {
  const s = p.score, note = p.left ? 'Left' : !p.here ? 'Away' : s ? STATE[s.state] : '';
  return h('li', { class: p.seat === you && 'you' },
    h('span', { class: 'place' }, place), h('b', {}, p.name), h('em', {}, note),
    h('small', {}, s ? `Wave ${s.wave} · vault ${s.castle} · ${num(s.kills)} kills · ${short(s.damage)} damage` : 'Getting ready'));
}

export function raceResult(players: readonly Player[], you: number): string {
  const [first] = standings(players);
  return first.seat === you ? 'You win the race!' : `${first.name} wins the race.`;
}

/** The live list of everybody in a race. */
export class Standings {
  readonly root = h('aside', { class: 'standings panel', 'aria-label': 'Standings' });
  private readonly table = h('div', { class: 'table' });
  private drawn = '';

  constructor() { this.root.append(this.table); }

  update(players: readonly Player[], you: number, online: boolean) {
    const key = JSON.stringify([players, you, online]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.table.replaceChildren(
      h('h3', {}, 'Standings'), h('ol', {}, ...standings(players).map((p, i) => row(p, i + 1, you))),
      !online ? h('p', { class: 'bad' }, 'Connection lost. Your game goes on.') : raceOver(players) ? h('p', {}, raceResult(players, you)) : '');
  }
}
