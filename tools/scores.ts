/** Scores the bot gets in the damage tests, to fit `MEDALS`: `vite-node tools/scores.ts <first seed> <games> [style]`. */
import { TESTS } from '../src/data/balance';
import { autoplay } from '../src/sim/autoplay';
import type { BotStyle } from '../src/sim/bot';

const first = Number(process.argv[2] ?? 1), games = Number(process.argv[3] ?? 20), style = (process.argv[4] ?? 'planner') as BotStyle;
const all = Array.from({ length: games }, (_, i) => autoplay(first + i, style).game.state.tests);
TESTS.forEach((wave, i) => {
  const scores = all.map((t) => t[i]).filter((v) => v !== undefined).sort((a, b) => a - b);
  console.log(`wave ${wave}: ${scores.length} games,`, [0.25, 0.5, 0.75, 0.9].map((q) => `p${q * 100} ${scores[Math.floor(q * (scores.length - 1))]}`).join(', '));
});
