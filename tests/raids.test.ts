import { describe, expect, it } from 'vitest';
import { PACK_IDS, raidPrice, raidWave } from '../src/data/raids';
import { waveFor } from '../src/data/waves';
import { nextMove } from '../src/sim/bot';
import { brokenRules } from '../src/sim/check';
import { readCommand } from '../src/sim/command';
import { fingerprint } from '../src/sim/fingerprint';
import { Game } from '../src/sim/game';

/** Plays until a wave of this number is over, or runs when `into` is set. */
function playTo(g: Game, wave: number, into = false) {
  while (g.state.wave < wave || (into && g.state.phase !== 'wave')) {
    const move = nextMove(g, 'planner');
    if (move) expect(g.dispatch(move)).toBeNull(); else { g.tick(); if (g.combat) g.combat.events.length = 0; }
  }
}
const got = (n: number, wave: number, pack: 'rats' | 'vipers' | 'crabs' = 'vipers') => ({ type: 'raided', n, from: 1, pack, wave }) as const;

describe('an attack in a race', () => {
  it('comes with the wave it was sent for, and only once', () => {
    const g = Game.begin(5, 'normal');
    playTo(g, 5);
    expect(g.dispatch(got(0, 6))).toBeNull();
    playTo(g, 5, true);
    expect(g.combat!.remaining).toBe(waveFor(5, 'normal').count);
    playTo(g, 6, true);
    const pack = raidWave('vipers', 6, 'normal');
    expect(g.combat!.remaining).toBe(waveFor(6, 'normal').count + pack.count);
    const seen = new Map<number, string>();
    while (g.state.phase === 'wave' && g.state.wave === 6) { g.tick(); for (const c of g.combat!.creeps) seen.set(c.id, c.kind); }
    expect([...seen.values()].filter((k) => k === 'fast')).toHaveLength(pack.count);
    expect(seen.size).toBe(waveFor(6, 'normal').count + pack.count);
    expect(brokenRules(g)).toEqual([]);
    playTo(g, 7, true);
    expect(g.combat!.remaining).toBe(waveFor(7, 'normal').count);
  });
  it('that is late comes with the next wave instead', () => {
    const g = Game.begin(5, 'normal');
    playTo(g, 5, true);
    g.dispatch(got(0, 5));
    playTo(g, 6, true);
    expect(g.combat!.remaining).toBeGreaterThan(waveFor(6, 'normal').count);
  });
  it('is paid for by the one who sends it, also when it is heard twice', () => {
    const g = Game.begin(5, 'normal');
    g.state.wave = 8; g.state.gold = 500;
    g.dispatch({ type: 'raid', n: 3, pack: 'crabs' });
    expect(g.state.gold).toBe(500 - raidPrice('crabs', 8));
    g.dispatch({ type: 'raid', n: 3, pack: 'crabs' });
    g.dispatch(got(2, 9));
    expect([g.state.gold, g.state.raids]).toEqual([500 - raidPrice('crabs', 8), { heard: 4, coming: [] }]);
  });
  it('costs more than it can bring the one who gets it', () => {
    for (const pack of PACK_IDS) for (let n = 5; n <= 51; n++) {
      const { count, bounty } = raidWave(pack, n, 'normal');
      expect(raidPrice(pack, n), `${pack} ${n}`).toBeGreaterThan(count * bounty);
    }
  });
  it('changes no gem', () => {
    const gems = (attacked: boolean) => {
      const g = Game.begin(9, 'easy'), kinds: string[] = [];
      let n = 0;
      while (g.state.wave < 12 && g.state.phase !== 'lost') {
        if (attacked && g.state.phase === 'ready') g.dispatch(got(n++, g.state.wave, 'rats'));
        // With gold, the two games would buy better odds at different times.
        g.state.gold = 0;
        const move = nextMove(g, 'naive');
        if (move) { g.dispatch(move); if (move.type === 'place') kinds.push(g.state.towers.at(-1)!.kind); } else g.tick();
      }
      return kinds;
    };
    const quiet = gems(false), loud = gems(true);
    expect(loud.length).toBeGreaterThan(20);
    expect(loud).toEqual(quiet.slice(0, loud.length));
  });
  it('leaves no trace in a game without attacks', () => {
    const g = Game.begin(5, 'normal');
    playTo(g, 4);
    expect(g.state).not.toHaveProperty('raids');
    expect(fingerprint(g.state)).toBe(fingerprint(Game.load(structuredClone(g.state)).state));
  });
  it('can never be a move of a game together or of one for the toplist', () => {
    expect(readCommand({ ...got(0, 6) })).toBeNull();
    expect(readCommand({ type: 'raid', n: 0, pack: 'rats' })).toBeNull();
  });
});
