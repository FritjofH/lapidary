import { TICK } from '../data/balance';
import { WAVES } from '../data/waves';
import type { Difficulty } from '../data/difficulty';
import { nextMove, type BotStyle } from './bot';
import { brokenRules } from './check';
import { Game, type Command } from './game';
import { as } from './seats';

export interface WaveLog { wave: number; castle: number; leaks: number; seconds: number; level: number; pathLength: number }
export interface GameLog { seed: number; won: boolean; wave: number; castle: number; waves: WaveLog[]; kinds: string[]; game: Game }

/** Far more than any wave takes. The Packrat can need some laps of a very long maze. */
const MAX_WAVE_SECONDS = 3000;

function check(game: Game, when: string) {
  const { seed, wave } = game.state, bad = brokenRules(game);
  if (bad.length > 0) throw new Error(`Seed ${seed}, wave ${wave}, ${when}: ${bad.join('; ')}`);
}

function make(game: Game, move: Command) {
  const { seed, wave } = game.state, error = game.dispatch(move);
  if (error) throw new Error(`Seed ${seed}, wave ${wave}: ${JSON.stringify(move)} was refused: ${error}`);
  if (move.type !== 'place') check(game, move.type);
}

/** Every player in turn makes a move of their own, until the wave starts. */
function takeTurns(game: Game, style: BotStyle) {
  const s = game.state;
  for (let seat = 0; seat < (s.seats?.length ?? 1); seat++)
    as(s, seat, () => {
      const move = s.seats?.[seat].go ? null : nextMove(game, style);
      if (move) make(game, move);
    });
}

function fight(game: Game): WaveLog {
  const s = game.state, { wave, leaks } = s;
  let ticks = 0;
  for (; s.phase === 'wave'; ticks++) {
    game.tick();
    game.combat!.events.length = 0;
    if (ticks * TICK > MAX_WAVE_SECONDS) throw new Error(`Seed ${s.seed}: wave ${wave} never ended`);
  }
  check(game, 'after the wave');
  return { wave, castle: s.castle, leaks: s.leaks - leaks, seconds: ticks * TICK, level: s.level, pathLength: game.combat!.ground.length };
}

/** Plays one full game, checking the rules as it goes. Throws on the first broken one. With a `lastWave` past the last boss, a winner goes on in endless mode. */
export function autoplay(seed: number, style: BotStyle, lastWave = WAVES.length, difficulty: Difficulty = 'normal', team = 1): GameLog {
  return autoplayOn(team === 1 ? Game.begin(seed, difficulty) : Game.together(seed, difficulty, team), style, lastWave);
}

/** The same for a game that has begun already. */
export function autoplayOn(game: Game, style: BotStyle, lastWave = WAVES.length): GameLog {
  const s = game.state, { seed } = s, waves: WaveLog[] = [];
  const over = () => s.phase === 'lost' || s.wave > lastWave || (s.phase === 'won' && lastWave === WAVES.length);
  while (!over()) {
    if (s.phase === 'won') make(game, { type: 'endless' });
    else if (s.phase === 'wave') waves.push(fight(game));
    else takeTurns(game, style);
  }
  return { seed, won: s.phase === 'won' || s.endless, wave: s.wave, castle: s.castle, waves, kinds: s.towers.map((t) => t.kind), game };
}
