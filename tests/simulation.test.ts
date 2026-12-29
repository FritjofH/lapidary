import { describe, expect, it } from 'vitest';
import { SIZE } from '../src/data/balance';
import { SLATE_KINDS } from '../src/data/slates';
import { GEM_TYPES, RECIPES, TOWERS } from '../src/data/towers';
import { autoplay } from '../src/sim/autoplay';
import { brokenRules } from '../src/sim/check';
import { Game, type Command } from '../src/sim/game';

describe('bot games', () => {
  // autoplay checks every rule after each move and wave, and throws on the first broken one.
  it.each([1, 2, 3, 4, 5, 6])('plays seed %i to its end without breaking a rule', (seed) => {
    const log = autoplay(seed, 'planner');
    expect(log.waves.length).toBeGreaterThan(5);
  }, 60_000);
});

describe('random input', () => {
  /** Mostly sensible, sometimes nonsense: bad ids, bad cells, commands in the wrong phase. */
  function randomCommand(g: Game, rnd: () => number): Command {
    const int = (n: number) => Math.floor(rnd() * n);
    const id = g.state.towers[int(g.state.towers.length + 1)]?.id ?? int(500);
    const at = { x: int(SIZE + 2) - 1, y: int(SIZE + 2) - 1 };
    const list: Command[] = [
      { type: 'place', ...at }, { type: 'place', ...at }, { type: 'place', ...at }, { type: 'keep', id },
      { type: 'merge', id, count: rnd() < 0.5 ? 2 : 4 }, { type: 'combine', id, recipe: int(RECIPES.length + 1) },
      { type: 'removeStone', ...at }, { type: 'upgradeOdds' }, { type: 'startWave' }, { type: 'repair' }, { type: 'downgrade', id },
      { type: 'wish', target: rnd() < 0.5 ? GEM_TYPES[int(8)] : SLATE_KINDS[int(12)] }, { type: 'slate', slate: SLATE_KINDS[int(12)], ...at }, { type: 'moveSlate', id: g.state.slates[0]?.id ?? id, ...at },
    ];
    return list[int(list.length)];
  }

  it.each([11, 12, 13, 14, 15, 16, 17, 18])('survives 3000 random commands, seed %i', (seed) => {
    let n = seed;
    const rnd = () => ((n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff) >>> 8) / 0x800000;
    const g = new Game(seed);
    g.state.gold = 500;
    for (let i = 0; i < 3000; i++) {
      const before = JSON.stringify(g.state);
      const command = randomCommand(g, rnd);
      const error = g.dispatch(command);
      if (error) expect(JSON.stringify(g.state), `refused ${command.type} changed the game`).toBe(before);
      for (let t = 0; t < 40; t++) g.tick();
      if (g.combat) g.combat.events.length = 0;
      expect(brokenRules(g)).toEqual([]);
    }
  }, 60_000);
});

describe('every tower', () => {
  it.each(Object.keys(TOWERS))('%s does something useful in a fight', (kind) => {
    const g = new Game(5);
    // Two of them by the path, a plain partner to receive auras, and flyers and walkers to act on.
    const spots = [[17, 17], [19, 17], [17, 19], [19, 19], [20, 20]];
    for (const [x, y] of spots) g.dispatch({ type: 'place', x, y });
    const [a, b] = g.state.towers;
    a.kind = kind;
    b.kind = 'D1';
    g.dispatch({ type: 'keep', id: a.id });
    g.state.towers.push(b);
    b.fresh = false;
    g.state.cells[b.y * SIZE + b.x] = b.id;
    g.state.wave = 44;
    g.dispatch({ type: 'startWave' });
    const helper = g.combat!.fighters.find((f) => f.tower === b)!;
    const boosted = helper.damage > 5 || helper.interval < 1 || helper.range > TOWERS.D1.range || helper.crits.length > 0;
    let cursed = false;
    for (let i = 0; i < 30 * 200 && g.state.phase === 'wave'; i++) {
      g.tick();
      cursed ||= g.combat!.creeps.some((c) => c.curse.armor + c.curse.slow + c.curse.magic > 0);
    }
    expect(a.totalDamage).toBeGreaterThan(0);
    const effects = TOWERS[kind].effects;
    if (effects.some((e) => e.k === 'aura')) expect(boosted).toBe(true);
    if (effects.some((e) => e.k === 'curse')) expect(cursed).toBe(true);
  });
});
