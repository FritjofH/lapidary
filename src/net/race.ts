import type { GameState } from '../sim/state';
import type { Link } from './link';
import type { Player, Score } from './messages';

export function scoreOf(s: GameState): Score {
  const state = s.phase === 'lost' && !s.endless ? 'lost' : s.phase === 'won' || s.endless ? 'won' : 'playing';
  return { wave: s.wave, castle: s.castle, kills: s.kills, damage: Math.round(Object.values(s.tally.damage).reduce((sum, n) => sum + n, 0)), state };
}

const NOTHING: Score = { wave: 1, castle: 0, kills: 0, damage: 0, state: 'playing' };
/** Who is ahead: a win, then the furthest wave, then what is left of the vault. */
export function standings(players: readonly Player[]): Player[] {
  const order = (p: Player) => { const s = p.score ?? NOTHING; return [Number(s.state === 'won'), s.wave, s.castle, s.kills, s.damage]; };
  return [...players].sort((a, b) => {
    const x = order(a), y = order(b), i = x.findIndex((v, k) => v !== y[k]);
    return i < 0 ? a.seat - b.seat : y[i] - x[i];
  });
}

/** Everyone's race is run. Whoever left does not hold up the result. */
export const raceOver = (players: readonly Player[]) => players.every((p) => (p.score && p.score.state !== 'playing') || !p.here);

/** Seconds between two reports. */
const EVERY = 1;

/** Tells the others how this player's own game goes. */
export class Reporter {
  private wait = 0;
  private told = '';

  constructor(private readonly link: Pick<Link, 'send'>) {}

  /** Said again after an interruption, because the last report may be lost. */
  forget() { this.told = ''; }

  update(s: GameState, dt: number) {
    this.wait -= dt;
    const score = scoreOf(s), news = JSON.stringify(score);
    const early = this.wait > 0 && score.state === 'playing';
    if (early || news === this.told) return;
    this.wait = EVERY;
    if (this.link.send({ t: 'score', score })) this.told = news;
  }
}
