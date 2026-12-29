import { PACK_IDS, raidPrice, RAIDS, type PackId } from '../src/data/raids';
import { WAVES } from '../src/data/waves';
import { nextMove, type BotStyle } from '../src/sim/bot';
import { Game } from '../src/sim/game';

/**
 * Lets bots race with attacks: `npx vite-node tools/raids.ts [games] [style] [first seed]`.
 * One player gets a number of packs with every wave, or pays for as many as it can. Attacks should hurt, but building well should win.
 */
const [games = 12, style = 'planner', first = 1] = [Number(process.argv[2] ?? 12), process.argv[3] ?? 'planner', Number(process.argv[4] ?? 1)];

interface Plan { gets?: (wave: number) => PackId[]; sends?: number; /** Attacks only in one of so many waves. */ every?: number; /** Attacks before it builds. */ greedy?: boolean }
/** `sent` has the packs by the wave in which they were paid. */
interface End { won: boolean; wave: number; castle: number; sent: Map<number, PackId[]> }

/** One bot in a race, with its side of the attacks. */
class Racer {
  readonly game: Game;
  readonly sent = new Map<number, PackId[]>();
  private n = 0;
  private attacked = 0;
  private warned = 0;

  constructor(seed: number, private readonly plan: Plan) { this.game = Game.begin(seed, 'normal'); }

  /** What the others sent for the wave that comes next. */
  hear() {
    const { wave } = this.game.state;
    if (this.warned === wave) return;
    this.warned = wave;
    const packs = wave >= RAIDS.first ? this.plan.gets?.(wave) ?? [] : [];
    for (const pack of packs) this.game.dispatch({ type: 'raided', n: this.n++, from: 1, pack, wave });
  }

  /** Once a wave: before it builds when it is greedy, and otherwise with what is left. */
  attack() {
    const { state: s } = this.game, { sends = 0, every = 1, greedy = false } = this.plan;
    const now = [this.attacked !== s.wave, greedy || s.phase === 'ready', s.wave >= RAIDS.first - 1, s.wave % every === 0];
    if (now.includes(false)) return;
    this.attacked = s.wave;
    for (const pack of mixed(sends)(s.wave)) this.pay(pack);
  }

  private pay(pack: PackId) {
    const { state: s } = this.game;
    if (s.gold < raidPrice(pack, s.wave)) return;
    this.game.dispatch({ type: 'raid', n: this.n++, pack });
    this.sent.set(s.wave, [...(this.sent.get(s.wave) ?? []), pack]);
  }

  build() { this.game.dispatch(nextMove(this.game, style as BotStyle)!); }
  fight() { this.game.tick(); this.game.combat!.events.length = 0; }
}

function play(seed: number, plan: Plan): End {
  const racer = new Racer(seed, plan), s = racer.game.state;
  while (s.phase !== 'won' && s.phase !== 'lost') {
    if (s.phase === 'wave') { racer.fight(); continue; }
    racer.hear();
    racer.attack();
    racer.build();
  }
  return { won: s.phase === 'won', wave: s.wave, castle: Math.max(0, s.castle), sent: racer.sent };
}

function mixed(count: number) { return (wave: number) => Array.from({ length: count }, (_, i) => PACK_IDS[(wave + i) % PACK_IDS.length]); }

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const seeds = Array.from({ length: games }, (_, i) => first + i);
const plain = seeds.map((seed) => play(seed, {}));
/** Like the standings: a win, then the wave, then the vault. */
const beats = (a: End, b: End) => Number(a.won) - Number(b.won) || a.wave - b.wave || a.castle - b.castle;

function report(name: string, plan: Plan) {
  const ends = plan === NONE ? plain : seeds.map((seed) => play(seed, plan)), better = ends.filter((e, i) => beats(e, plain[i]) > 0).length;
  console.log(name.padEnd(34), `wins ${String(ends.filter((e) => e.won).length).padStart(2)}/${games}`, ` wave ${mean(ends.map((e) => e.wave)).toFixed(1).padStart(4)}`, ` vault ${mean(ends.map((e) => e.castle)).toFixed(0).padStart(3)}`,
    ` attacks sent ${mean(ends.map((e) => [...e.sent.values()].flat().length)).toFixed(0).padStart(3)}`, plan === NONE ? '' : ` better than without: ${better}`);
}

const NONE: Plan = {};
const each = (pack: PackId, count: number) => () => Array<PackId>(count).fill(pack);

report(`${style}, no attacks`, NONE);
for (const pack of PACK_IDS) report(`gets 1 ${pack} with every wave`, { gets: each(pack, 1) });
report('gets 1 with every third wave', { gets: (w) => (w % 3 ? [] : mixed(1)(w / 3)) });
for (const count of [2, 3]) report(`gets ${count} with every wave`, { gets: mixed(count) });

/** An attacker against somebody who only builds, side by side with the same gems. */
function duel(name: string, plan: Plan) {
  const wins = seeds.map((seed) => { const attacker = play(seed, plan); return beats(attacker, play(seed, { gets: (w) => attacker.sent.get(w - 1) ?? [] })); });
  report(name, plan);
  console.log(' '.repeat(34), `beats a builder it attacks ${wins.filter((w) => w > 0).length}/${games}`);
}
duel('sends 1 in every third wave', { sends: 1, every: 3 });
duel('sends 1 a wave with what is left', { sends: 1 });
duel('sends 3 a wave before it builds', { sends: 3, greedy: true });
console.log(`Prices at waves 5, 20 and ${WAVES.length - 1}: ${[5, 20, WAVES.length - 1].map((n) => raidPrice('vipers', n)).join(', ')}`);
