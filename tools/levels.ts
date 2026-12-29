/** How far the bots get on each difficulty: `vite-node tools/levels.ts <first seed> <games> [style] [difficulty] [players]`. */
import { DIFFICULTY_ORDER, type Difficulty } from '../src/data/difficulty';
import { autoplay } from '../src/sim/autoplay';
import type { BotStyle } from '../src/sim/bot';

const first = Number(process.argv[2] ?? 1), games = Number(process.argv[3] ?? 20), team = Number(process.argv[6] ?? 1);
for (const style of (process.argv[4]?.split(',') ?? ['planner', 'expert']) as BotStyle[])
  for (const difficulty of (process.argv[5]?.split(',') ?? DIFFICULTY_ORDER) as Difficulty[]) {
    const logs = Array.from({ length: games }, (_, i) => autoplay(first + i, style, undefined, difficulty, team));
    const ends = logs.map((l) => l.wave).sort((a, b) => a - b), won = logs.filter((l) => l.won);
    console.log(style, difficulty, `won ${won.length}/${games}`, `waves ${ends[Math.floor(games * 0.1)]}/${ends[Math.floor(games / 2)]}/${ends[Math.floor(games * 0.9)]}`,
      `vault ${Math.round(won.reduce((n, l) => n + l.castle, 0) / Math.max(1, won.length))}`, `slates ${(logs.reduce((n, l) => n + l.game.state.slates.length, 0) / games).toFixed(1)}`, `tests ${logs.at(-1)!.game.state.tests}`);
  }
