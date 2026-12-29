/**
 * Bots play games alone: `vite-node tools/expedition.ts <mode> <first seed> <games> [style]`. One line a game; `tools/simulate.mjs` runs many and adds them up.
 * A mode is `classic`, `none` (no relics), `random`, or relics such as `glass+oath`: the bot gets those, one at each choice, and no others; any other word skips a choice.
 * `@hard` behind a mode sets the difficulty.
 */
import type { Difficulty } from '../src/data/difficulty';
import { isRelic } from '../src/data/relics';
import { autoplayOn } from '../src/sim/autoplay';
import type { BotStyle } from '../src/sim/bot';
import { Game } from '../src/sim/game';
import { pathLength } from '../src/sim/track';

const [name, first, games, style = 'expert'] = process.argv.slice(2), [mode, difficulty = 'normal'] = name.split('@') as [string, Difficulty?];

function giveOnly(game: Game, wanted: string[]) {
  const dispatch = game.dispatch.bind(game), e = game.state.expedition!;
  game.dispatch = (c) => {
    if (c.type !== 'relic') return dispatch(c);
    const relic = wanted.shift();
    if (!isRelic(relic)) { e.offer = null; return null; }
    e.offer = [relic];
    return dispatch({ type: 'relic', relic });
  };
}

for (let seed = Number(first); seed < Number(first) + Number(games); seed++) {
  const board = Math.imul(seed, 0x2545f491) >>> 0, game = mode === 'classic' ? Game.begin(seed, difficulty) : Game.expedition(seed, difficulty, board);
  if (mode !== 'random' && mode !== 'classic') giveOnly(game, mode.split('+'));
  try {
    const log = autoplayOn(game, style as BotStyle);
    console.log([name, seed, Number(log.won), log.wave, log.castle, Math.round(pathLength(game.route))].join(' '));
  } catch (e) {
    console.log([name, seed, 'broken', String(e)].join(' '));
  }
}
