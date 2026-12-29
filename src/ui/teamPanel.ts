import type { Player } from '../net/messages';
import { allSeats, gemsPerRound } from '../sim/seats';
import type { GameState } from '../sim/state';
import { h } from './dom';
import './standings.css';

/** What each player of a team is doing. */
export function doing(s: GameState, seat: number): string {
  const { phase, go } = allSeats(s)[seat], placed = s.towers.filter((t) => t.fresh && t.owner === seat).length;
  if (phase === 'place') return `Placing, ${placed} of ${gemsPerRound(s)}`;
  if (phase === 'choose') return 'Choosing a gem';
  if (phase === 'ready') return go ? 'Ready' : 'Looking around';
  return '';
}

/** Who plays along, and who the wave is waiting for. */
export class TeamPanel {
  readonly root = h('aside', { class: 'standings panel', 'aria-label': 'Team' });
  private drawn = '';

  constructor(private readonly skip: (seat: number) => void) {}

  update(s: GameState, players: readonly Player[], { you, online }: { you: number; online: boolean }) {
    const rows = players.map((p) => ({ ...p, doing: doing(s, p.seat), holdsUp: !p.here && !allSeats(s)[p.seat].go && s.phase !== 'wave' })), key = JSON.stringify([rows, you, online]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.root.replaceChildren(h('h3', {}, 'Team'),
      h('ol', {}, ...rows.map((p) => h('li', { class: p.seat === you && 'you' },
        h('span', { class: 'place' }, p.doing === 'Ready' ? '✓' : ''), h('b', {}, p.name), h('em', {}, p.here ? p.doing : 'Away'),
        p.holdsUp && h('button', { onclick: () => this.skip(p.seat) }, 'Go on without this player')))),
      online ? '' : h('p', { class: 'bad' }, 'Connection lost. Trying to get back in.'));
  }
}
