import { DOWNGRADE_COST, LEVEL_COST, MAX_MVP, MAX_QUALITY, MAX_WISH, ODDS, REPAIR_HP, repairCost, WISH_CHANCE, wishCost, type Point } from '../data/balance';
import { SLATES, type SlateKind } from '../data/slates';
import { GEM_TYPES, RECIPES, TOWERS, type GemType } from '../data/towers';
import { petrify } from './cells';
import { canBuild, cellIndex, inside } from './grid';
import { boardOf } from './makeBoard';
import { noteGem } from './feats';
import { ingredients } from './recipes';
import { gemsLeft, lostGems, perksOf, vaultOf } from './relics';
import { gemsPerRound, isOwn, ownGems } from './seats';
import { gemDice, random, STONE, towerById, type GameState, type Tower } from './state';
import { count } from './tally';

/** Every command returns null when it worked, or a message for the player. */
export type Outcome = string | null;

const BUILD_ERRORS = {
  outside: 'That is off the map.',
  reserved: 'Keep the entrance, checkpoints and vault clear.',
  occupied: 'Something already stands there.',
  blocks: 'That would seal the path.',
};

const isGem = (v: string): v is GemType => (GEM_TYPES as readonly string[]).includes(v);

/** The gem a wish brings next. For a slate that is the first of its gems this round still lacks. */
function wishedGem(s: GameState, target: GemType | SlateKind): GemType {
  if (isGem(target)) return target;
  const { gems } = SLATES[target], have = ownGems(s).map((t) => TOWERS[t.kind].gem!.type);
  return gems.find((g) => !have.includes(g)) ?? gems[0];
}

function rollGem(s: GameState): string {
  const dice = gemDice(s, ownGems(s).length), types = gemsLeft(s);
  const luck = random(dice), any = types[Math.floor(random(dice) * types.length)];
  const granted = s.wish !== null && luck < WISH_CHANCE[s.wish.strength - 1] ? wishedGem(s, s.wish.target) : null;
  let roll = random(dice) * 100;
  const quality = ODDS[s.level - 1].findIndex((p) => (roll -= p) < 0) + 1;
  const better = granted && s.wish!.strength === MAX_WISH ? 1 : 0;
  const kind = `${granted ?? any}${Math.min(MAX_QUALITY - 1, quality + better + perksOf(s).quality)}`;
  noteGem(s.feats, kind, s.wave, s.level, quality);
  return kind;
}

/** The gem that was taken back this round and waits to be placed again. */
const heldGem = (s: GameState) => (s.undone?.wave === s.wave ? s.undone.kind : null);

/** Slates do not block the way, but nothing can be built on one. */
export const canPlace = (s: GameState, x: number, y: number) => (s.slates.some((o) => o.x === x && o.y === y) ? 'occupied' : canBuild(s.cells, x, y, boardOf(s)));

function placeRefusal(s: GameState): Outcome {
  if (s.phase !== 'place') return s.phase === 'choose' ? 'Choose a gem to keep first.' : 'You can only place gems between waves.';
  return s.expedition?.offer ? 'Choose a relic first.' : null;
}

export function place(s: GameState, { x, y }: Point): Outcome {
  const early = placeRefusal(s);
  if (early) return early;
  const error = canPlace(s, x, y);
  if (error) return BUILD_ERRORS[error];
  const tower: Tower = {
    id: s.nextId++, x, y, kind: heldGem(s) ?? rollGem(s), fresh: true, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0,
  };
  if (s.undone) s.undone.kind = null;
  if (s.seats) tower.owner = s.at;
  s.towers.push(tower);
  s.cells[cellIndex(x, y)] = tower.id;
  if (ownGems(s).length === gemsPerRound(s)) s.phase = 'choose';
  return null;
}

function undoRefusal(s: GameState): Outcome {
  const placing = s.phase === 'place' || s.phase === 'choose';
  if (!placing || ownGems(s).length === 0) return 'There is no new gem to take back.';
  return s.undone?.wave === s.wave ? 'You can take back one gem a round.' : null;
}
export const canUndo = (s: GameState) => undoRefusal(s) === null;

/** Takes back the gem placed last. The same gem is placed again, so that nobody can ask for a better one. Once a round, or players would look at every gem before they choose its cell. */
export function undo(s: GameState): Outcome {
  const refused = undoRefusal(s);
  if (refused) return refused;
  const { id, x, y, kind } = ownGems(s).at(-1)!;
  s.towers = s.towers.filter((t) => t.id !== id);
  s.cells[cellIndex(x, y)] = 0;
  s.undone = { wave: s.wave, kind };
  s.phase = 'place';
  return null;
}

/** Ends the choice. Gems that were neither kept nor used up are left as scraps. */
function settle(s: GameState, kept: Tower, used: Tower[] = []) {
  const stones = ownGems(s).filter((t) => t !== kept);
  s.scraps = stones.filter((t) => !used.includes(t)).map((t) => t.kind);
  s.wish = null;
  petrify(s, stones);
  kept.fresh = false;
  delete kept.owner;
  s.phase = 'ready';
}

function chosen(s: GameState, id: number): Tower | string {
  if (s.phase !== 'choose') return 'Place all your gems first.';
  const tower = towerById(s, id);
  return tower && isOwn(s, tower) ? tower : 'Choose one of your new gems.';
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
  if (!isOwn(s, tower) || !gem || gem.quality >= MAX_QUALITY || !perksOf(s).merge) return null;
  if (ownGems(s).filter((t) => t.kind === tower.kind).length < count) return null;
  return `${gem.type}${Math.min(MAX_QUALITY, gem.quality + count / 2)}`;
}

export function merge(s: GameState, id: number, count: 2 | 4): Outcome {
  const tower = chosen(s, id);
  if (typeof tower === 'string') return tower;
  const kind = mergeResult(s, tower, count);
  if (!kind) return `That needs ${count} identical gems from this round.`;
  const used = ownGems(s).filter((t) => t !== tower && t.kind === tower.kind).slice(0, count - 1);
  tower.kind = kind;
  settle(s, tower, used);
  return null;
}

export function combine(s: GameState, id: number, recipe: number): Outcome {
  if (!isBuilding(s)) return 'You can combine gems between waves.';
  const tower = towerById(s, id);
  if (!tower) return 'Select a gem first.';
  const used = tower.fresh && s.phase !== 'choose' ? 'Place all your gems first.' : ingredients(s, tower, recipe);
  if (typeof used === 'string') return used;
  if (!used) return 'You do not have all the parts.';
  tower.kind = RECIPES[recipe].out;
  count(s.tally.made, tower.kind);
  tower.mvp = Math.min(MAX_MVP, Math.max(...used.map((t) => t.mvp)));
  tower.kills = used.reduce((sum, t) => sum + t.kills, 0);
  if (tower.fresh) settle(s, tower, used);
  else petrify(s, used.filter((t) => t !== tower));
  return null;
}

export function removeStone(s: GameState, { x, y }: Point): Outcome {
  if (!isBuilding(s)) return 'You can remove stones between waves.';
  if (!inside(x, y) || s.cells[cellIndex(x, y)] !== STONE) return 'There is no stone there.';
  s.cells[cellIndex(x, y)] = 0;
  return null;
}

export const isBuilding = (s: GameState) => s.phase === 'place' || s.phase === 'choose' || s.phase === 'ready';

/** Gold for the next level, or null at the top. */
export const levelCost = (s: GameState): number | null => (perksOf(s).odds ? (LEVEL_COST[s.level - 1] ?? null) : null);

export function upgradeOdds(s: GameState): Outcome {
  if (s.phase === 'won' || s.phase === 'lost') return 'The game is over.';
  const cost = levelCost(s);
  if (cost === null) return perksOf(s).odds ? 'Your odds are as good as they get.' : 'A relic keeps your odds where they are.';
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

export const canWish = (s: GameState) => s.phase === 'place' && !s.expedition?.offer && (s.wish?.strength ?? 0) < MAX_WISH && ownGems(s).length === 0 && heldGem(s) === null;

/** False for gems that a relic took away, and for slates that need one. */
export function canHope(s: GameState, target: GemType | SlateKind): boolean {
  const lost = lostGems(s);
  return !(isGem(target) ? [target] : SLATES[target].gems).some((g) => lost.includes(g));
}

function wishRefusal(s: GameState, target: GemType | SlateKind): Outcome {
  if (s.wish?.strength === MAX_WISH) return 'This wish cannot get stronger.';
  if (!canWish(s)) return 'Wish before you place the first gem of a round.';
  if (s.wish) return s.wish.target === target ? null : 'You already wished for something else this round.';
  if (!isGem(target) && !Object.hasOwn(SLATES, target)) return 'You cannot wish for that.';
  return canHope(s, target) ? null : 'Those gems never come again.';
}

/** Makes a wish, or strengthens the one already made. */
export function wish(s: GameState, target: GemType | SlateKind): Outcome {
  const strength = (s.wish?.strength ?? 0) + 1, refused = wishRefusal(s, target) ?? pay(s, wishCost(s.wave, strength));
  if (!refused) s.wish = { target, strength };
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
  if (s.castle >= vaultOf(s)) return 'The vault is whole.';
  const refused = pay(s, repairCost(s.repairs));
  if (refused) return refused;
  s.repairs++;
  s.castle = Math.min(vaultOf(s), s.castle + REPAIR_HP);
  return null;
}
