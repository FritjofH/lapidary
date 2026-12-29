/**
 * Bots play expeditions: `vite-node tools/expedition.ts <classic|none|random|relic+relic…> <first seed> <games> [style]`. One line a game, to be added up.
 * With names of relics the bot gets those, one at each choice, and no others; any other word skips a choice.
 */
import { isRelic } from '../src/data/relics';
import { autoplayOn } from '../src/sim/autoplay';
import type { BotStyle } from '../src/sim/bot';
import { Game } from '../src/sim/game';
import { pathLength } from '../src/sim/track';

const [mode, first, games, style = 'expert'] = process.argv.slice(2);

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
  const board = Math.imul(seed, 0x2545f491) >>> 0, game = mode === 'classic' ? Game.begin(seed, 'normal') : Game.expedition(seed, 'normal', board);
  if (mode !== 'random' && mode !== 'classic') giveOnly(game, mode.split('+'));
  const log = autoplayOn(game, style as BotStyle);
  console.log([mode, seed, Number(log.won), log.wave, log.castle, Math.round(pathLength(game.route))].join(' '));
}
