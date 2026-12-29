export type GemType = 'B' | 'D' | 'E' | 'G' | 'P' | 'Q' | 'R' | 'Y';

export type Effect =
  // On hit
  | { k: 'slow'; pct: number; splash?: number }
  | { k: 'poison'; dps: number }
  | { k: 'armor'; amount: number }
  | { k: 'cleave'; pct: number; radius: number }
  | { k: 'multi'; targets: number }
  | { k: 'crit'; chance: number; mult: number }
  | { k: 'chain'; chance: number; damage: number; targets: number }
  | { k: 'stun'; chance: number; time: number }
  | { k: 'airBonus'; mult: number }
  // Always on, around the tower
  | { k: 'burn'; dps: number; radius: number }
  | { k: 'aura'; stat: AuraStat; amount: number; radius: number }
  | { k: 'curse'; stat: CurseStat; amount: number; radius: number; airOnly?: boolean }
  // Slates, on creatures that walk over them
  | { k: 'spores'; dps: number; radius: number }
  | { k: 'hold'; time: number; radius: number }
  // On kill
  | { k: 'greed'; chance: number; mult: number }
  | { k: 'mend'; chance: number };

/** speed and damage are fractions, range is in cells, crit is the chance of a double hit. */
export type AuraStat = 'speed' | 'damage' | 'range' | 'crit';
export type CurseStat = 'slow' | 'armor' | 'magic';

export interface TowerDef {
  id: string;
  name: string;
  damage: number;
  /** Seconds between attacks. */
  rate: number;
  /** In cells. */
  range: number;
  effects: Effect[];
  /** Set on plain gems only. */
  gem?: { type: GemType; quality: number };
  /** Gem types that colour the model. */
  colors: GemType[];
  secret?: boolean;
}

export interface Recipe { out: string; in: string[] }

export const GEM_TYPES: readonly GemType[] = ['B', 'D', 'E', 'G', 'P', 'Q', 'R', 'Y'];
export const GEM_NAMES: Record<GemType, string> = {
  B: 'Sapphire', D: 'Diamond', E: 'Opal', G: 'Emerald', P: 'Amethyst', Q: 'Aquamarine', R: 'Ruby', Y: 'Topaz',
};
export const QUALITY_NAMES = ['Chipped', 'Flawed', 'Normal', 'Flawless', 'Perfect', 'Huge'];

/** The source data measures range in Dota units; one grid cell is 128 of them. */
const cells = (units: number) => Math.round((units / 128) * 10) / 10;

interface GemRow { damage: number[]; rate: number[]; range: number[]; effects: (i: number) => Effect[] }

const same = (v: number, last = v) => [v, v, v, v, v, last];

const GEM_ROWS: Record<GemType, GemRow> = {
  B: {
    damage: [2, 4, 6, 8, 10, 36], rate: same(1, 0.6), range: same(600),
    effects: (i) => [{ k: 'slow', pct: [0.15, 0.2, 0.26, 0.32, 0.38, 0.6][i] }],
  },
  D: { damage: [5, 10, 20, 40, 80, 460], rate: same(1, 0.7), range: same(500), effects: () => [] },
  E: {
    damage: [1, 2, 3, 4, 5, 6], rate: same(1), range: same(500),
    effects: (i) => [{ k: 'aura', stat: 'speed', amount: 0.2 + i * 0.1, radius: cells(664) }],
  },
  G: {
    damage: [2, 4, 6, 8, 10, 12], rate: same(1), range: same(500),
    effects: (i) => [{ k: 'poison', dps: [2, 4, 8, 16, 32, 128][i] }],
  },
  P: {
    damage: [2, 4, 6, 8, 10, 70], rate: same(0.6), range: same(500),
    effects: (i) => [{ k: 'armor', amount: [2, 4, 8, 16, 32, 64][i] }],
  },
  // Its big attack-speed bonus is folded into the rate.
  Q: {
    damage: [2, 4, 8, 16, 24, 80], rate: [0.33, 0.3, 0.27, 0.23, 0.2, 0.1], range: same(400, 500), effects: () => [],
  },
  R: {
    damage: [4, 8, 12, 24, 48, 150], rate: same(1), range: same(500),
    effects: (i) => [{ k: 'cleave', pct: [0.3, 0.4, 0.5, 0.6, 0.7, 1][i], radius: cells([150, 175, 200, 225, 250, 350][i]) }],
  },
  Y: {
    damage: [3, 6, 9, 18, 36, 200], rate: same(1.3, 0.6), range: [600, 500, 500, 500, 500, 5000],
    effects: () => [{ k: 'multi', targets: 3 }],
  },
};

type SpecialRow = [id: string, name: string, colors: string, damage: number, rate: number, range: number, effects: Effect[], recipes: string[]];

const slow = (pct: number, splash?: number): Effect => ({ k: 'slow', pct, splash });
const poison = (dps: number): Effect => ({ k: 'poison', dps });
const armor = (amount: number): Effect => ({ k: 'armor', amount });
const cleave = (pct: number, units: number): Effect => ({ k: 'cleave', pct, radius: cells(units) });
const multi = (targets: number): Effect => ({ k: 'multi', targets });
const crit = (chance: number, mult: number): Effect => ({ k: 'crit', chance, mult });
const chain = (chance: number, damage: number, targets: number): Effect => ({ k: 'chain', chance, damage, targets });
const stun = (chance: number, time: number): Effect => ({ k: 'stun', chance, time });
const burn = (dps: number, units: number): Effect => ({ k: 'burn', dps, radius: cells(units) });
const aura = (stat: AuraStat, amount: number, units: number): Effect => ({ k: 'aura', stat, amount, radius: cells(units) });
const curse = (stat: CurseStat, amount: number, units: number): Effect => ({ k: 'curse', stat, amount, radius: cells(units) });
const airCurse = (stat: CurseStat, amount: number, units: number): Effect => ({ k: 'curse', stat, amount, radius: cells(units), airOnly: true });

const SPECIALS: SpecialRow[] = [
  ['silver', 'Silver', 'BD', 30, 1, 600, [slow(0.25)], ['B1 Y1 D1']],
  ['silverKnight', 'Silver Knight', 'BDR', 100, 0.8, 700, [cleave(0.5, 200), slow(0.3)], ['silver Q2 R3']],
  ['pinkDiamond', 'Pink Diamond', 'DP', 110, 1, 600, [crit(0.1, 5)], ['D5 Y3 D3']],
  ['hugePinkDiamond', 'Huge Pink Diamond', 'DPR', 310, 0.8, 700, [cleave(0.5, 200), crit(0.1, 5), slow(0.3)], ['pinkDiamond silverKnight silver']],
  ['kohinoor', 'Koh-i-Noor', 'DP', 1300, 0.6, 700, [cleave(0.7, 250), crit(0.1, 5), armor(64)], ['hugePinkDiamond P6 D6', 'P1 P2 P3 P4 P5']],

  ['malachite', 'Malachite', 'GQ', 15, 0.4, 600, [multi(3)], ['E1 Q1 G1']],
  ['vividMalachite', 'Vivid Malachite', 'GQ', 50, 0.4, 700, [multi(5)], ['malachite D2 Y3']],
  ['uranium238', 'Uranium-238', 'YG', 120, 0.7, 700, [multi(10)], ['Y5 E2 B3']],
  ['uranium235', 'Uranium-235', 'YG', 220, 0.6, 800, [multi(10)], ['uranium238 vividMalachite malachite']],
  ['depletedUranium', 'Depleted Uranium', 'YQ', 410, 0.4, 5000, [multi(10)], ['uranium235 Q6 Y6', 'Q1 Q2 Q3 Q4 Q5']],

  ['starRuby', 'Star Ruby', 'R', 0, 1, 400, [burn(40, 400)], ['R2 R1 P1']],
  ['volcano', 'Volcano', 'RY', 0, 1, 500, [burn(200, 500)], ['starRuby R4 P3']],
  ['bloodstone', 'Bloodstone', 'RG', 35, 1, 700, [chain(0.3, 150, 5)], ['R5 Q4 P3']],
  ['antiqueBloodstone', 'Antique Bloodstone', 'RG', 70, 1, 800, [chain(0.25, 1200, 5), burn(320, 500)], ['bloodstone volcano R2']],
  ['blackPrince', "Black Prince's Ruby", 'RP', 70, 0.8, 800, [chain(0.25, 2500, 5), burn(1200, 500), poison(128)], ['antiqueBloodstone R6 G6', 'R1 R2 R3 R4 R5']],

  ['jade', 'Jade', 'G', 25, 0.5, 800, [poison(16)], ['G3 E3 B2']],
  ['greyJade', 'Grey Jade', 'GD', 60, 0.5, 800, [aura('range', 1.5, 500), poison(48)], ['jade B4 Q3']],
  ['imperialJade', 'Imperial Jade', 'GP', 160, 0.5, 1000, [poison(120), aura('range', 2, 500), aura('crit', 0.1, 300)], ['greyJade G4 P2']],
  ['cullinan', 'Cullinan', 'D', 3150, 0.8, 1200, [aura('range', 2, 500), aura('crit', 0.15, 300), crit(0.1, 5)], ['imperialJade D6 B6', 'D1 D2 D3 D4 D5']],
  ['luckyJade', 'Lucky Jade', 'GY', 60, 0.5, 900, [poison(64), { k: 'mend', chance: 0.04 }, airCurse('armor', 10, 600)], ['jade quartz G3']],

  ['quartz', 'Quartz', 'DR', 30, 0.6, 500, [airCurse('armor', 10, 600), airCurse('slow', 0.4, 600)], ['G4 R3 P2']],
  ['lazurite', 'Charming Lazurite', 'BP', 90, 0.6, 800, [airCurse('armor', 10, 700), airCurse('slow', 0.5, 700), airCurse('magic', 0.5, 700), { k: 'airBonus', mult: 2 }], ['quartz P4 Y2']],
  ['goldenJubilee', 'Golden Jubilee', 'YR', 1500, 0.7, 800, [airCurse('armor', 30, 800), airCurse('slow', 0.5, 800), { k: 'airBonus', mult: 3 }], ['lazurite Y6 R6', 'Y1 Y2 Y3 Y4 Y5']],

  ['gold', 'Gold', 'Y', 60, 0.8, 600, [armor(32)], ['P5 P4 D2']],
  ['egyptGold', 'Egypt Gold', 'YP', 130, 0.8, 700, [armor(48), { k: 'greed', chance: 0.15, mult: 10 }], ['gold P5 Q2']],
  ['darkEmerald', 'Dark Emerald', 'G', 80, 0.5, 700, [stun(0.1, 1)], ['G5 B4 Y2']],
  ['emeraldGolem', 'Emerald Golem', 'GY', 260, 0.5, 700, [stun(0.12, 1.2), armor(32)], ['gold darkEmerald D3']],
  ['paraiba', 'Paraíba Tourmaline', 'Q', 60, 0.6, 600, [curse('armor', 15, 700)], ['Q5 E4 G2']],
  ['carvedTourmaline', 'Carved Tourmaline', 'QG', 190, 0.6, 700, [stun(0.1, 1), curse('armor', 30, 900)], ['paraiba darkEmerald G2']],
  ['starOfAdam', 'Star of Adam', 'BG', 700, 0.8, 800, [poison(600), armor(64), slow(0.5, 2)], ['carvedTourmaline G6 P6', 'G1 G2 G3 G4 G5']],

  ['deepSeaPearl', 'Deep Sea Pearl', 'EB', 80, 0.6, 500, [aura('damage', 0.2, 600)], ['Q4 D4 E2']],
  ['catsEye', "Chrysoberyl Cat's Eye", 'EY', 20, 1, 500, [aura('speed', 0.6, 600), aura('damage', 0.5, 500)], ['E5 D4 Q3']],
  ['redCoral', 'Red Coral', 'RE', 120, 0.6, 500, [aura('speed', 0.8, 700), aura('damage', 0.6, 600)], ['catsEye deepSeaPearl E4']],
  ['zumurud', 'Natural Zumurud', 'GB', 180, 0.6, 600, [poison(150)], ['deepSeaPearl G5 D3']],
  ['carmenLucia', 'Carmen Lúcia', 'RE', 300, 0.6, 600, [aura('speed', 1.6, 700), aura('damage', 1, 700)], ['redCoral E6 Q6', 'E1 E2 E3 E4 E5']],

  ['yellowSapphire', 'Yellow Sapphire', 'YB', 70, 1, 600, [curse('slow', 0.45, 400), cleave(0.5, 200)], ['B5 Y4 R4']],
  ['northernEye', "Northern Saber's Eye", 'BR', 140, 0.8, 700, [curse('slow', 0.5, 500), chain(0.25, 900, 10)], ['yellowSapphire bloodstone B5']],
  ['starSapphire', 'Star Sapphire', 'B', 900, 0.8, 700, [aura('speed', 0.7, 660), slow(0.65, 2), curse('slow', 0.6, 600)], ['yellowSapphire B6 E6', 'B1 B2 B3 B4 B5']],
];

const SECRETS: SpecialRow[] = [
  ['obsidian', 'Obsidian', 'PB', 820, 0.8, 800, [cleave(0.7, 250), slow(0.45)], ['B5 Y5 D5']],
  ['agate', 'Agate', 'QE', 430, 0.3, 5000, [multi(5)], ['Q5 E5 G5']],
  ['prismaticHeart', 'Prismatic Heart', 'RGB', 1220, 0.5, 1000, [stun(0.05, 1), chain(0.3, 2500, 5)], ['R5 G5 B5']],
  ['tidestone', 'Tidestone', 'BGQ', 700, 0.8, 800, [curse('armor', 30, 900), armor(64), airCurse('slow', 0.6, 900), airCurse('magic', 0.5, 900)], ['B5 G5 B4 G4']],
  ['burningStone', 'Burning Stone', 'RP', 0, 0.5, 800, [burn(1800, 800)], ['R5 P5 R4 P4']],
];

export const TOWERS: Record<string, TowerDef> = {};
export const RECIPES: Recipe[] = [];

for (const type of GEM_TYPES) {
  const row = GEM_ROWS[type];
  for (let i = 0; i < 6; i++) {
    const id = `${type}${i + 1}`;
    TOWERS[id] = {
      id, name: `${QUALITY_NAMES[i]} ${GEM_NAMES[type]}`, damage: row.damage[i], rate: row.rate[i],
      range: cells(row.range[i]), effects: row.effects(i), gem: { type, quality: i + 1 }, colors: [type],
    };
  }
}

function addSpecials(rows: SpecialRow[], secret: boolean) {
  for (const [id, name, colors, damage, rate, range, effects, recipes] of rows) {
    TOWERS[id] = { id, name, damage, rate, range: cells(range), effects, colors: colors.split('') as GemType[], secret };
    for (const r of recipes) RECIPES.push({ out: id, in: r.split(' ') });
  }
}
addSpecials(SPECIALS, false);
addSpecials(SECRETS, true);
