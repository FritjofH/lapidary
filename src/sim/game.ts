import { MAX_MVP, medalFor, MEDALS, TESTS, type Point } from '../data/balance';
import type { Difficulty } from '../data/difficulty';
import type { PackId } from '../data/raids';
import type { RelicId } from '../data/relics';
import type { SlateKind } from '../data/slates';
import type { GemType } from '../data/towers';
import { isWild, WAVES, type Wave } from '../data/waves';
import { Combat } from './combat';
import { noteWave } from './feats';
import { emptyCells } from './board';
import { findRoute, Track } from './grid';
import { boardOf } from './makeBoard';
import { raid, raided, takeRaids } from './raids';
import { extraIn, offerAfter, perksOf, takeRelic, vaultOf, waveIn } from './relics';
import { combine, downgrade, keep, merge, place, removeStone, repair, undo, upgradeOdds, isBuilding, wish, type Outcome } from './round';
import { as, clearScraps, earn, everyoneIsReady, finishRound, give, openSeats, players, setPhase, setReady, sit, sitsHere, standUp } from './seats';
import { laySlate, moveSlate } from './slates';
import { swap } from './swap';
import { newState, type GameState, type Tower } from './state';

export type Command =
  | { type: 'place'; x: number; y: number }
  | { type: 'undo' }
  | { type: 'keep'; id: number }
  | { type: 'merge'; id: number; count: 2 | 4 }
  | { type: 'combine'; id: number; recipe: number }
  | { type: 'removeStone'; x: number; y: number }
  | { type: 'upgradeOdds' }
  | { type: 'wish'; target: GemType | SlateKind }
  | { type: 'downgrade'; id: number }
  | { type: 'repair' }
  | { type: 'endless' }
  | { type: 'swap'; id: number; other: number }
  | { type: 'slate'; slate: SlateKind; x: number; y: number }
  | { type: 'moveSlate'; id: number; x: number; y: number }
  /** Only in an expedition: one of the relics on offer. */
  | { type: 'relic'; relic: RelicId }
  /** Only in a game together: gold for another player. */
  | { type: 'give'; seat: number; gold: number }
  /** Only in a race: this player sent an attack, or gets one. `n` counts the attacks of the race. */
  | { type: 'raid'; n: number; pack: PackId }
  | { type: 'raided'; n: number; from: number; pack: PackId; wave: number }
  | { type: 'startWave' };

function goEndless(s: GameState): Outcome {
  if (s.phase !== 'won') return 'Win the game first.';
  s.endless = true;
  s.wave++;
  setPhase(s, 'place');
  return null;
}

const MOVES: { [K in Exclude<Command['type'], 'startWave'>]: (s: GameState, c: Extract<Command, { type: K }>) => Outcome } = {
  place, undo,
  keep: (s, c) => keep(s, c.id),
  merge: (s, c) => merge(s, c.id, c.count),
  combine: (s, c) => combine(s, c.id, c.recipe),
  removeStone,
  upgradeOdds,
  wish: (s, c) => wish(s, c.target),
  downgrade: (s, c) => downgrade(s, c.id),
  repair,
  endless: goEndless,
  swap: (s, c) => swap(s, c.id, c.other),
  slate: (s, c) => laySlate(s, c.slate, c.x, c.y),
  moveSlate: (s, c) => moveSlate(s, c.id, c.x, c.y),
  relic: (s, c) => takeRelic(s, c.relic),
  give: (s, c) => give(s, c.seat, c.gold),
  raid, raided,
};

const CHANGES_ROUTE = new Set<Command['type']>(['place', 'undo', 'removeStone']);

/** The whole game without any graphics. Everything a player does goes through `dispatch`. */
export class Game {
  combat: Combat | null = null;
  lastMvp: number | null = null;
  private leaksBefore = 0;
  private routeCache: Point[] | null = null;

  constructor(seed: number, readonly state: GameState = newState(seed)) {}

  static begin(seed: number, difficulty: Difficulty) { return new Game(seed, newState(seed, difficulty)); }

  /** A game alone on a new board. The same `board` number is the same board, whatever gems come. */
  static expedition(seed: number, difficulty: Difficulty, board: number) {
    const state: GameState = { ...newState(seed, difficulty), expedition: { board, relics: [], offer: null } };
    state.cells = emptyCells(boardOf(state));
    return new Game(seed, state);
  }

  /** A game for several players, seen from the place of one of them. */
  static together(seed: number, difficulty: Difficulty, seats: number, at = 0) {
    const game = Game.begin(seed, difficulty);
    openSeats(game.state, seats);
    sit(game.state, at);
    return game;
  }

  /** Saves are only taken between waves, so there is never a fight to restore. */
  static load(state: GameState) { return new Game(state.seed, state); }

  get route(): Point[] { return (this.routeCache ??= findRoute(this.state.cells, boardOf(this.state))!); }

  dispatch(c: Command): Outcome {
    const outcome = this.run(c);
    if (CHANGES_ROUTE.has(c.type)) this.routeCache = null;
    return outcome;
  }

  /** A move of one of several players. */
  dispatchAs(seat: number, c: Command): Outcome { return as(this.state, seat, () => this.dispatch(c)); }

  /** Goes on without a player who is away. */
  skip(seat: number): Outcome {
    return as(this.state, seat, () => {
      if (!isBuilding(this.state)) return 'The wave runs already.';
      if (this.state.phase !== 'ready') finishRound(this.state);
      return this.startWave();
    });
  }

  /** A player leaves for good. The others go on as a smaller team. */
  leave(seat: number): Outcome {
    const s = this.state;
    if (!sitsHere(s, seat)) return 'Nobody sits there.';
    as(s, seat, () => {
      if (isBuilding(s)) finishRound(s);
      standUp(s);
    });
    if (isBuilding(s) && everyoneIsReady(s)) this.beginWave();
    return null;
  }

  private run(c: Command): Outcome {
    if (c.type === 'startWave') return this.startWave();
    const move = MOVES[c.type] as (s: GameState, c: Command) => Outcome;
    return move(this.state, c);
  }

  private startWave(): Outcome {
    if (this.state.phase !== 'ready') return 'Keep a gem before the wave starts.';
    setReady(this.state);
    if (everyoneIsReady(this.state)) this.beginWave();
    return null;
  }

  private beginWave() {
    const s = this.state;
    this.combat = new Combat(s, waveIn(s, s.wave, players(s)), new Track(this.route), takeRaids(s));
    clearScraps(s);
    this.leaksBefore = s.leaks;
    setPhase(s, 'wave');
  }

  tick() {
    if (!this.combat || this.state.phase !== 'wave') return;
    this.combat.tick();
    if (this.state.castle <= 0) setPhase(this.state, 'lost');
    else if (this.combat.done) this.endWave();
  }

  /** What is being fought, or comes next. */
  get wave(): Wave { return this.state.phase === 'wave' && this.combat ? this.combat.wave : waveIn(this.state, this.state.wave, players(this.state)); }

  /** The kind of a fight that is not a wave of its own, while it lasts. */
  get extra() { const { kind } = this.wave; return isWild(kind) ? null : kind; }

  /** True while the colossus walks. */
  get testing() { return this.extra === 'test'; }

  private endWave() {
    const s = this.state, { extra } = this, next = extra ? null : extraIn(s, s.wave, players(s));
    if (extra === 'test') this.scoreTest(this.combat!);
    else if (!extra) this.award();
    if (next) this.combat = new Combat(s, next, new Track(this.route));
    else this.advance();
  }

  private scoreTest({ testScore, testTime }: Combat) {
    const s = this.state, score = Math.round(testScore / players(s)), test = TESTS.indexOf(s.wave), medal = medalFor(test, score);
    s.tests.push(score);
    s.testTimes.push(testTime);
    if (medal) earn(s, MEDALS[test][medal].gold);
  }

  /** The tower that did most in the wave earns an MVP stack. */
  private award() {
    const s = this.state;
    const mvp = s.towers.reduce<Tower | null>((best, t) => (t.waveDamage > (best?.waveDamage ?? 0) ? t : best), null);
    if (mvp && perksOf(s).mvp) mvp.mvp = Math.min(MAX_MVP, mvp.mvp + 1);
    this.lastMvp = mvp?.id ?? null;
    noteWave(s.feats, s.wave, s.leaks > this.leaksBefore, mvp);
  }

  private advance() {
    const s = this.state;
    for (const t of s.towers) t.cooldown = 0;
    s.castle = Math.min(s.castle, vaultOf(s));
    if (s.wave === WAVES.length) { setPhase(s, 'won'); return; }
    if (s.expedition) s.expedition.offer = offerAfter(s, s.wave);
    s.wave++;
    setPhase(s, 'place');
  }
}
