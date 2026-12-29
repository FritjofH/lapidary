import { ARMOR_OF, type ArmorType } from './armor';
import { MEDALS, TESTS } from './balance';
import { power } from '../sim/exact';
import { DIFFICULTIES, HASTE_FROM, type Difficulty } from './difficulty';

export type CreepKind = 'normal' | 'swarm' | 'fast' | 'armored' | 'warded' | 'flying' | 'boss' | 'final' | 'test' | 'packrat';

/** Creatures that come in ordinary waves. */
export type WildKind = Exclude<CreepKind, 'test' | 'packrat'>;
export const isWild = (kind: CreepKind): kind is WildKind => kind !== 'test' && kind !== 'packrat';

export interface Wave {
  kind: CreepKind;
  count: number;
  hp: number;
  /** Cells per second. */
  speed: number;
  armor: number;
  /** Share of magic damage ignored: poison, burn and lightning. */
  magic: number;
  bounty: number;
  /** Castle HP lost per leak. */
  leak: number;
  /** Seconds between spawns. */
  gap: number;
  coat: ArmorType;
  /** Tougher creatures that carry a lot of gold. */
  gilded: boolean;
}

export const KIND_INFO: Record<CreepKind, { name: string; hint: string }> = {
  normal: { name: 'Spiders', hint: 'No tricks.' },
  swarm: { name: 'Rats', hint: 'Many and weak. Area damage and extra targets shine.' },
  fast: { name: 'Vipers', hint: 'Quick. Slow them.' },
  armored: { name: 'Crabs', hint: 'Heavy armour. Use amethyst, poison or burn.' },
  warded: { name: 'Rune frogs', hint: 'Resist poison, burn and lightning.' },
  flying: { name: 'Wasps', hint: 'They ignore the maze and fly from checkpoint to checkpoint.' },
  boss: { name: 'Tyrant', hint: 'One huge creep that shrugs off most slows and stuns.' },
  final: { name: 'The Vaultbreaker', hint: 'It sheds its armour twice, and each time it breaks free and speeds up. If it reaches the vault, all is lost.' },
  test: { name: 'Stone colossus', hint: 'It does no harm. The damage it takes is your score, and killing it earns the gold medal.' },
  packrat: { name: 'The Packrat', hint: 'It raids the vault, runs back to the entrance and comes again, until it is dead.' },
};

const CYCLE: WildKind[] = ['normal', 'swarm', 'fast', 'flying', 'armored', 'normal', 'warded', 'flying', 'swarm', 'boss'];

/** Every seventh wave is gilded: more health, a coat of gold, and a bounty to match. */
export const GILDED = { every: 7, hp: 1.4, bounty: 3 };
export const isGilded = (n: number) => n % GILDED.every === 0 && !isFinal(n);
const LAST_CYCLE = 50, WAVE_COUNT = LAST_CYCLE + 1;
/** Health grows by this much per wave in endless mode, where the towers have little left to gain. */
const ENDLESS_GROWTH = 1.12;
/** The last boss returns this often in endless mode. */
export const FINAL_EVERY = 25;
const isFinal = (n: number) => n === WAVE_COUNT || (n > LAST_CYCLE && n % FINAL_EVERY === 0);

const SHAPE: Record<WildKind, { count: number; hp: number; speed: number; armor: number; magic: number; leak: number; gap: number }> = {
  normal: { count: 10, hp: 1, speed: 2.3, armor: 1, magic: 0.1, leak: 2, gap: 0.9 },
  swarm: { count: 20, hp: 0.5, speed: 2.5, armor: 0.5, magic: 0, leak: 1, gap: 0.45 },
  fast: { count: 10, hp: 0.8, speed: 3.6, armor: 0.7, magic: 0.1, leak: 2, gap: 0.8 },
  armored: { count: 10, hp: 0.9, speed: 2, armor: 2.5, magic: 0.1, leak: 2, gap: 1 },
  warded: { count: 10, hp: 1, speed: 2.3, armor: 1, magic: 0.6, leak: 2, gap: 0.9 },
  flying: { count: 10, hp: 0.27, speed: 2.1, armor: 0.6, magic: 0.1, leak: 2, gap: 1 },
  boss: { count: 1, hp: 3.5, speed: 1.7, armor: 1.5, magic: 0.25, leak: 30, gap: 1 },
  final: { count: 1, hp: 5, speed: 1.6, armor: 1.5, magic: 0.25, leak: 100, gap: 1 },
};

/**
 * HP of a normal creep at some waves; the rest is filled in between. Fitted with `tools/capacity.ts`:
 * between what a weak and a typical game of the planner bot can hold.
 */
const HP_ANCHORS: [wave: number, hp: number][] = [
  [1, 3], [2, 6], [3, 14], [4, 36], [6, 110], [10, 315], [16, 1120], [20, 2300], [26, 6200], [30, 11300], [36, 26000], [40, 45000], [46, 96000], [50, 152000], [51, 152000],
];

function baseHp(n: number): number {
  if (n > WAVE_COUNT) return baseHp(WAVE_COUNT) * power(ENDLESS_GROWTH, n - WAVE_COUNT);
  const i = Math.max(1, HP_ANCHORS.findIndex(([w]) => w >= n));
  const [w0, h0] = HP_ANCHORS[i - 1], [w1, h1] = HP_ANCHORS[i];
  return h0 * power(h1 / h0, (n - w0) / (w1 - w0));
}

type WildWave = Wave & { kind: WildKind };

/** The gold that all creatures of an ordinary wave bring together. */
export const purseOf = (n: number) => 10 + n * 2.5;

function makeWave(n: number, kind: WildKind = isFinal(n) ? 'final' : CYCLE[(n - 1) % 10], gilded = isGilded(n)): WildWave {
  const s = SHAPE[kind];
  const purse = purseOf(n) * (gilded ? GILDED.bounty : 1);
  return {
    kind, count: s.count, hp: Math.round(baseHp(n) * s.hp * (gilded ? GILDED.hp : 1)), speed: s.speed * (1 + n * 0.004),
    armor: Math.round(s.armor * n * 0.35), magic: s.magic, leak: s.leak, gap: s.gap,
    bounty: Math.max(1, Math.round(purse / s.count)),
    coat: gilded ? 'gilt' : ARMOR_OF[kind], gilded,
  };
}

export const WAVES: WildWave[] = Array.from({ length: WAVE_COUNT }, (_, i) => makeWave(i + 1));

/** A wave as a difficulty makes it. Past the last one come the waves of endless mode. */
export const waveFor = (n: number, difficulty: Difficulty, players = 1): Wave => healthier(toughen(WAVES[n - 1] ?? makeWave(n), n, difficulty), TEAM_HP[players - 1]);

/** Creatures of one kind, as strong as those of a wave. */
export const packWave = (kind: WildKind, n: number, difficulty: Difficulty): Wave => toughen(makeWave(n, kind, false), n, difficulty);

/** Health of creatures for 1, 2, 3 and 4 players. Fitted with bots, so that a team wins about as often as one player alone. */
const TEAM_HP = [1, 2.6, 4.3, 5.3];
const healthier = <W extends Wave>(w: W, times: number): W => ({ ...w, hp: Math.round(w.hp * times) });

function toughen<W extends Wave>(w: W, n: number, difficulty: Difficulty): W {
  const d = DIFFICULTIES[difficulty], hasty = n >= HASTE_FROM && w.kind !== 'flying';
  return { ...w, hp: Math.round(w.hp * d.hp), armor: w.armor + d.armor, speed: w.speed * (hasty ? d.haste : 1) };
}

/** The colossus is the same on every difficulty, so that scores can be compared. Its health is the score for a gold medal. */
export const testWave = (n: number): Wave => ({ kind: 'test', count: 1, hp: MEDALS[TESTS.indexOf(n)].gold.score, speed: 1.7, armor: Math.round(n * 0.35), magic: 0.1, bounty: 0, leak: 0, gap: 1, coat: 'stone', gilded: false });

/**
 * Comes after one wave, and runs lap after lap. Each time it reaches the vault it takes `leak`, gets back the share `heal`
 * of its health on the first `heals` laps, and loses `wear` armour, also below zero, so that a weak maze is not at it for ever.
 */
export const PACKRAT = { after: 25, hp: 45000, leak: 5, heals: 2, heal: 0.1, wear: 5, bounty: 60, /** More health for each player after the first: their longer maze already makes the chase longer. */ mate: 0.5 };
const packratWave: Wave = {
  kind: 'packrat', count: 1, hp: PACKRAT.hp, speed: 2.2, armor: 10, magic: 0.1, bounty: PACKRAT.bounty, leak: PACKRAT.leak, gap: 1, coat: ARMOR_OF.packrat, gilded: false,
};

/** The fight that follows a wave at once, if there is one. It grows with the number of players. */
export function extraAfter(n: number, difficulty: Difficulty, players = 1): Wave | null {
  if (TESTS.includes(n)) return healthier(testWave(n), players);
  return n === PACKRAT.after ? healthier(toughen(packratWave, n, difficulty), 1 + PACKRAT.mate * (players - 1)) : null;
}
