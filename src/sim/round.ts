import { CASTLE_HP, DOWNGRADE_COST, GEMS_PER_ROUND, LEVEL_COST, MAX_MVP, MAX_QUALITY, ODDS, REPAIR_HP, repairCost, WISH_CHANCE, wishCost } from '../data/balance';
import { GEM_TYPES, RECIPES, TOWERS, type GemType } from '../data/towers';
import { canBuild, cellIndex, inside } from './grid';
import { ingredients } from './recipes';
import { random, STONE, towerById, type GameState, type Tower } from './state';
import { count } from './tally';

/** Every command returns null when it worked, or a message for the player. */
export type Outcome = string | null;

const BUILD_ERRORS = {
  outside: 'That is off the map.',
  reserved: 'Keep the entrance, checkpoints and vault clear.',
  occupied: 'Something already stands there.',
  blocks: 'That would seal the path.',
};

function rollGem(s: GameState): string {
  const granted = s.wish !== null && random(s) < WISH_CHANCE;
  const type = granted ? s.wish : GEM_TYPES[Math.floor(random(s) * GEM_TYPES.length)];
  let roll = random(s) * 100;
  const quality = ODDS[s.level - 1].findIndex((p) => (roll -= p) < 0) + 1;
  return `${type}${quality}`;
}

/** Slates do not block the way, but nothing can be built on one. */
export const canPlace = (s: GameState, x: number, y: number) => (s.slates.some((o) => o.x === x && o.y === y) ? 'occupied' : canBuild(s.cells, x, y));

export function place(s: GameState, x: number, y: number): Outcome {
  if (s.phase !== 'place') return s.phase === 'choose' ? 'Choose a gem to keep first.' : 'You can only place gems between waves.';
  const error = canPlace(s, x, y);
  if (error) return BUILD_ERRORS[error];
  const tower: Tower = {
    id: s.nextId++, x, y, kind: rollGem(s), fresh: true, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0,
  };
  s.towers.push(tower);
  s.cells[cellIndex(x, y)] = tower.id;
  if (s.towers.filter((t) => t.fresh).length === GEMS_PER_ROUND) s.phase = 'choose';
  return null;
}

function petrify(s: GameState, gone: Tower[]) {
  for (const t of gone) s.cells[cellIndex(t.x, t.y)] = STONE;
  s.towers = s.towers.filter((t) => !gone.includes(t));
}

/** Ends the choice. Gems that were neither kept nor used up are left as scraps. */
function settle(s: GameState, kept: Tower, used: Tower[] = []) {
  const stones = s.towers.filter((t) => t.fresh && t !== kept);
  s.scraps = stones.filter((t) => !used.includes(t)).map((t) => t.kind);
  s.wish = null;
  petrify(s, stones);
  kept.fresh = false;
  s.phase = 'ready';
}

function chosen(s: GameState, id: number): Tower | string {
  if (s.phase !== 'choose') return 'Place all five gems first.';
  const tower = towerById(s, id);
  return tower?.fresh ? tower : 'Choose one of the five new gems.';
}

export function keep(s: GameState, id: number): Outcome {
  const tower = chosen(s, id);
  if (typeof tower === 'string') return tower;
  settle(s, tower);
  return null;
}

/** What merging `count` copies gives, or null if this round does not allow it. */
export function mergeResult(s: GameState, tower: Tower, count: 2 | 4): string | null {
  const gem = TOWERS[tower.kind].gem;
  if (!tower.fresh || !gem || gem.quality >= MAX_QUALITY) return null;
  if (s.towers.filter((t) => t.fresh && t.kind === tower.kind).length < count) return null;
  return `${gem.type}${Math.min(MAX_QUALITY, gem.quality + count / 2)}`;
}

export function merge(s: GameState, id: number, count: 2 | 4): Outcome {
  const tower = chosen(s, id);
  if (typeof tower === 'string') return tower;
  const kind = mergeResult(s, tower, count);
  if (!kind) return `That needs ${count} identical gems from this round.`;
  const used = s.towers.filter((t) => t.fresh && t !== tower && t.kind === tower.kind).slice(0, count - 1);
  tower.kind = kind;
  settle(s, tower, used);
  return null;
}

export function combine(s: GameState, id: number, recipe: number): Outcome {
  if (!isBuilding(s)) return 'You can combine gems between waves.';
  const tower = towerById(s, id);
  if (!tower) return 'Select a gem first.';
  if (tower.fresh && s.phase !== 'choose') return 'Place all five gems first.';
  const used = ingredients(s, tower, recipe);
  if (!used) return 'You do not have all the parts.';
  tower.kind = RECIPES[recipe].out;
  count(s.tally.made, tower.kind);
  tower.mvp = Math.min(MAX_MVP, Math.max(...used.map((t) => t.mvp)));
  if (tower.fresh) settle(s, tower, used);
  else petrify(s, used.filter((t) => t !== tower));
  return null;
}

export function removeStone(s: GameState, x: number, y: number): Outcome {
  if (!isBuilding(s)) return 'You can remove stones between waves.';
  if (!inside(x, y) || s.cells[cellIndex(x, y)] !== STONE) return 'There is no stone there.';
  s.cells[cellIndex(x, y)] = 0;
  return null;
}

export const isBuilding = (s: GameState) => s.phase === 'place' || s.phase === 'choose' || s.phase === 'ready';

/** Gold for the next level, or null at the top. */
export const levelCost = (s: GameState): number | null => LEVEL_COST[s.level - 1] ?? null;

export function upgradeOdds(s: GameState): Outcome {
  if (s.phase === 'won' || s.phase === 'lost') return 'The game is over.';
  const cost = levelCost(s);
  if (cost === null) return 'Your odds are as good as they get.';
  if (s.gold < cost) return `That costs ${cost} gold.`;
  s.gold -= cost;
  s.level++;
  return null;
}

/** Takes the gold for something, or says what is missing. */
function pay(s: GameState, cost: number): Outcome {
  if (s.gold < cost) return `That costs ${cost} gold.`;
  s.gold -= cost;
  return null;
}

export const canWish = (s: GameState) => s.phase === 'place' && s.wish === null && !s.towers.some((t) => t.fresh);

export function wish(s: GameState, gem: GemType): Outcome {
  if (!canWish(s)) return 'Wish before you place the first gem of a round.';
  if (!GEM_TYPES.includes(gem)) return 'There is no such gem.';
  const refused = pay(s, wishCost(s.wave));
  if (!refused) s.wish = gem;
  return refused;
}

export function downgrade(s: GameState, id: number): Outcome {
  const tower = chosen(s, id);
  if (typeof tower === 'string') return tower;
  const { type, quality } = TOWERS[tower.kind].gem!;
  if (quality === 1) return 'A chipped gem cannot go lower.';
  const refused = pay(s, DOWNGRADE_COST);
  if (!refused) tower.kind = `${type}${quality - 1}`;
  return refused;
}

export function repair(s: GameState): Outcome {
  if (!isBuilding(s)) return 'You can repair the vault between waves.';
  if (s.castle >= CASTLE_HP) return 'The vault is whole.';
  const refused = pay(s, repairCost(s.repairs));
  if (refused) return refused;
  s.repairs++;
  s.castle = Math.min(CASTLE_HP, s.castle + REPAIR_HP);
  return null;
}
