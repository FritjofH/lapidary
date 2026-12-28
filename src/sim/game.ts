import { CASTLE_HP, MAX_MVP, type Point } from '../data/balance';
import { WAVES } from '../data/waves';
import { Combat } from './combat';
import { findRoute, Track } from './grid';
import { combine, keep, merge, place, removeStone, upgradeOdds, type Outcome } from './round';
import { newState, type GameState, type Tower } from './state';

export type Command =
  | { type: 'place'; x: number; y: number }
  | { type: 'keep'; id: number }
  | { type: 'merge'; id: number; count: 2 | 4 }
  | { type: 'combine'; id: number; recipe: number }
  | { type: 'removeStone'; x: number; y: number }
  | { type: 'upgradeOdds' }
  | { type: 'startWave' };

/** The whole game without any graphics. Everything a player does goes through `dispatch`. */
export class Game {
  combat: Combat | null = null;
  lastMvp: number | null = null;
  private routeCache: Point[] | null = null;

  constructor(seed: number, readonly state: GameState = newState(seed)) {}

  /** Saves are only taken between waves, so there is never a fight to restore. */
  static load(state: GameState) { return new Game(state.seed, state); }

  get route(): Point[] { return (this.routeCache ??= findRoute(this.state.cells)!); }

  dispatch(c: Command): Outcome {
    const outcome = this.run(c);
    if (c.type === 'place' || c.type === 'removeStone') this.routeCache = null;
    return outcome;
  }

  private run(c: Command): Outcome {
    const s = this.state;
    switch (c.type) {
      case 'place': return place(s, c.x, c.y);
      case 'keep': return keep(s, c.id);
      case 'merge': return merge(s, c.id, c.count);
      case 'combine': return combine(s, c.id, c.recipe);
      case 'removeStone': return removeStone(s, c.x, c.y);
      case 'upgradeOdds': return upgradeOdds(s);
      case 'startWave': return this.startWave();
    }
  }

  private startWave(): Outcome {
    if (this.state.phase !== 'ready') return 'Keep a gem before the wave starts.';
    this.combat = new Combat(this.state, WAVES[this.state.wave - 1], new Track(this.route));
    this.state.phase = 'wave';
    return null;
  }

  tick() {
    if (!this.combat || this.state.phase !== 'wave') return;
    this.combat.tick();
    if (this.state.castle <= 0) this.state.phase = 'lost';
    else if (this.combat.done) this.endWave();
  }

  private endWave() {
    const s = this.state;
    const mvp = s.towers.reduce<Tower | null>((best, t) => (t.waveDamage > (best?.waveDamage ?? 0) ? t : best), null);
    if (mvp) mvp.mvp = Math.min(MAX_MVP, mvp.mvp + 1);
    this.lastMvp = mvp?.id ?? null;
    for (const t of s.towers) t.cooldown = 0;
    s.castle = Math.min(s.castle, CASTLE_HP);
    if (s.wave === WAVES.length) { s.phase = 'won'; return; }
    s.wave++;
    s.phase = 'place';
  }
}
