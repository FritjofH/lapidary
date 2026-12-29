import { TICK } from '../data/balance';
import { WAVES } from '../data/waves';
import type { Difficulty } from '../data/difficulty';
import { nextMove, type BotStyle } from './bot';
import { brokenRules } from './check';
import { Game } from './game';

export interface WaveLog { wave: number; castle: number; leaks: number; seconds: number; level: number; pathLength: number }
export interface GameLog { seed: number; won: boolean; wave: number; castle: number; waves: WaveLog[]; kinds: string[]; game: Game }

const MAX_WAVE_SECONDS = 900;

/** Plays one full game, checking the rules as it goes. Throws on the first broken one. */
export function autoplay(seed: number, style: BotStyle, lastWave = WAVES.length, difficulty: Difficulty = 'normal', endless = false): GameLog {
  const game = Game.begin(seed, difficulty), s = game.state, waves: WaveLog[] = [];
  const check = (when: string) => {
    const bad = brokenRules(game);
    if (bad.length > 0) throw new Error(`Seed ${seed}, wave ${s.wave}, ${when}: ${bad.join('; ')}`);
  };
  while (s.phase !== 'lost' && s.wave <= lastWave) {
    if (s.phase === 'won') {
      if (!endless) break;
      game.dispatch({ type: 'endless' });
    }
    const move = nextMove(game, style);
    if (move) {
      const error = game.dispatch(move);
      if (error) throw new Error(`Seed ${seed}, wave ${s.wave}: ${JSON.stringify(move)} was refused: ${error}`);
      if (move.type !== 'place') check(move.type);
      continue;
    }
    const wave = s.wave, leaks = s.leaks;
    let ticks = 0;
    for (; s.phase === 'wave'; ticks++) {
      game.tick();
      game.combat!.events.length = 0;
      if (ticks * TICK > MAX_WAVE_SECONDS) throw new Error(`Seed ${seed}: wave ${wave} never ended`);
    }
    check('after the wave');
    waves.push({ wave, castle: s.castle, leaks: s.leaks - leaks, seconds: ticks * TICK, level: s.level, pathLength: game.combat!.ground.length });
  }
  return { seed, won: s.phase === 'won' || s.endless, wave: s.wave, castle: s.castle, waves, kinds: s.towers.map((t) => t.kind), game };
}
