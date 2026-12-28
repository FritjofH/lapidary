import { RECIPES } from '../data/towers';
import { towerById, type GameState, type Tower } from './state';

/** Gems of this round and kept gems are separate pools. */
const poolOf = (s: GameState, tower: Tower) => s.towers.filter((t) => t.fresh === tower.fresh);

/** The towers a recipe would use up with `tower` as the base, or null if it cannot be made. */
export function ingredients(s: GameState, tower: Tower, recipe: number): Tower[] | null {
  const rest = RECIPES[recipe]?.in.slice() ?? [];
  const own = rest.indexOf(tower.kind);
  if (own < 0) return null;
  rest.splice(own, 1);
  const pool = poolOf(s, tower).filter((t) => t !== tower);
  // Spend the least decorated copy first.
  pool.sort((a, b) => a.mvp - b.mvp || a.id - b.id);
  const used = [tower];
  for (const kind of rest) {
    const i = pool.findIndex((t) => t.kind === kind);
    if (i < 0) return null;
    used.push(...pool.splice(i, 1));
  }
  return used;
}

/** Recipes that can be made right now with this tower as the base. */
export function recipesFor(s: GameState, id: number): number[] {
  const tower = towerById(s, id);
  if (!tower) return [];
  return RECIPES.map((_, i) => i).filter((i) => ingredients(s, tower, i) !== null);
}

export interface RecipeProgress { recipe: number; have: boolean[]; missing: number }

/** How far one pool gets towards a recipe. */
export function progress(s: GameState, recipe: number, fresh: boolean): RecipeProgress {
  const pool = s.towers.filter((t) => t.fresh === fresh).map((t) => t.kind);
  const have = RECIPES[recipe].in.map((kind) => {
    const i = pool.indexOf(kind);
    if (i >= 0) pool.splice(i, 1);
    return i >= 0;
  });
  return { recipe, have, missing: have.filter((h) => !h).length };
}
