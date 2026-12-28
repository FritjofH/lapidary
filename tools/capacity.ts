/** Measures how much creep HP a defence can take on each wave: `vite-node tools/capacity.ts <style> <first seed> <games>`. */
import { TICK } from '../src/data/balance';
import { WAVES, type Wave } from '../src/data/waves';
import { nextMove, type BotStyle } from '../src/sim/bot';
import { Combat } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import { Track } from '../src/sim/grid';

const style = process.argv[2] as BotStyle, first = Number(process.argv[3]), games = Number(process.argv[4]);
const PROBE = [1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 18, 20, 23, 26, 28, 30, 33, 36, 38, 40, 43, 46, 48, 50];

function leakShare(game: Game, wave: Wave): number {
  const state = structuredClone(game.state);
  state.castle = 1e9;
  const fight = new Combat(state, wave, new Track(game.route)), before = state.leaks;
  for (let t = 0; !fight.done && t < 600 / TICK; t++) { fight.tick(); fight.events.length = 0; }
  return (state.leaks - before) / wave.count;
}

for (let seed = first; seed < first + games; seed++) {
  const game = new Game(seed), found: Record<number, number> = {};
  for (;;) {
    const s = game.state, move = nextMove(game, style);
    if (!move) break;
    if (move.type === 'startWave' && PROBE.includes(s.wave)) {
      const wave = WAVES[s.wave - 1];
      let low = Math.log(0.5), high = Math.log(5e7);
      for (let i = 0; i < 9; i++) {
        const mid = (low + high) / 2;
        if (leakShare(game, { ...wave, hp: Math.exp(mid) }) <= 0.1) low = mid; else high = mid;
      }
      found[s.wave] = Math.exp(low);
    }
    game.dispatch(move);
    // Win every wave outright, so that all games reach wave 50.
    if (game.combat && s.phase === 'wave') {
      for (const f of game.combat.fighters) { f.damage += 1e9; f.range = 99; (f as { def: unknown }).def = { ...f.def, damage: 1 }; }
      while (s.phase === 'wave') { game.tick(); s.castle = 100; }
    }
  }
  console.log(JSON.stringify(found));
}
