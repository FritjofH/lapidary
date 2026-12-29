/** How many waves winners last in endless mode: `vite-node tools/endless.ts <first seed> <games> [style]`. */
import { autoplay } from '../src/sim/autoplay';
import type { BotStyle } from '../src/sim/bot';

const first = Number(process.argv[2] ?? 1), games = Number(process.argv[3] ?? 20), style = (process.argv[4] ?? 'planner') as BotStyle;
const ends = Array.from({ length: games }, (_, i) => autoplay(first + i, style, 999, 'normal', true)).filter((l) => l.won).map((l) => l.wave).sort((a, b) => a - b);
console.log(`${ends.length}/${games} won, then fell at waves ${ends.join(' ')}`);
