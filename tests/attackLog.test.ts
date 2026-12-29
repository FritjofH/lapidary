import { expect, it, vi } from 'vitest';
import type { Link } from '../src/net/link';
import type { Player, Stamped } from '../src/net/messages';
import { Game, type Command } from '../src/sim/game';

vi.mock('../src/ui/raidPanel', () => ({ RaidPanel: class { update() {} }, packName: (p: string) => p }));
const { Attacks } = await import('../src/attacks');

const players = ['Anna', 'Bob', 'Cleo'].map((name, seat) => ({ seat, name, here: true, left: false, score: null })) as Player[];
const attack = (n: number, seat: number, to: number, wave = 6): Stamped => ({ n, tick: 0, seat, move: { type: 'raid', to, pack: 'rats', wave } as Stamped['move'] });
/** The page of Bob, with a game that may come from a save. */
function page(game: Game) {
  const done: Command[] = [], said: string[] = [], again = vi.fn();
  const link = { you: 1, room: { players }, send: () => true, again, progress: () => ({ moves: 0, tick: 0 }) } as unknown as Link;
  const attacks = new Attacks(link, { state: () => game.state, carryOut: (c) => { done.push(c); game.dispatch(c); }, say: (t) => said.push(t) });
  return { attacks, done, said, again, link };
}

it('each attack counts once, also when the page is loaded again and hears them all anew', () => {
  const game = Game.begin(3, 'normal');
  game.state.gold = 100;
  const log = [attack(0, 0, 1), attack(1, 0, 2), attack(2, 1, 0)], a = page(game);
  a.attacks.hear(log.slice(0, 1)); a.attacks.hear(log);
  expect(a.done.map((c) => c.type)).toEqual(['raided', 'raid']);
  expect(a.link.progress()).toEqual({ moves: 3, tick: 0 });
  const { gold } = game.state, saved = structuredClone(game.state);
  expect(gold).toBeLessThan(100);
  const b = page(Game.load(saved));
  b.attacks.hear([...log, attack(3, 2, 1)]);
  expect(b.done).toEqual([{ type: 'raided', n: 3, from: 2, pack: 'rats', wave: 6 }]);
  expect(b.said).toEqual(['Cleo sends you rats with wave 6.']);
  expect([saved.gold, saved.raids!.coming.length]).toEqual([gold, 2]);
});

it('asks again when one is missing', () => {
  const a = page(Game.begin(3, 'normal'));
  a.attacks.hear([attack(1, 0, 1)]);
  expect([a.again.mock.calls.length, a.done]).toEqual([1, []]);
});
