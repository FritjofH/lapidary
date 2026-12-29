import { RECIPES, TOWERS } from '../data/towers';
import { poolOf, progress } from '../sim/recipes';
import type { GameState } from '../sim/state';

export type RecipeFilter = 'all' | 'close' | 'started';

export interface RecipePart { kind: string; /** The tower that fills this part, if there is one. */ towerId: number | null }

export interface RankedRecipe {
  recipe: number;
  out: string;
  /** An undiscovered secret: `parts` is empty and `missing` is null, so nothing leaks. */
  hidden: boolean;
  parts: RecipePart[];
  missing: number | null;
  /** Whether the parts come from this round's gems (true) or the kept ones (false). */
  fresh: boolean;
}

const STORAGE_KEY = 'lapidary.found';
const SECRET_HINTS: Record<string, string> = {
  obsidian: 'Its heavy blows spread, and leave creeps slow.',
  agate: 'Strikes several creeps at once, wherever they are.',
  prismaticHeart: 'Lightning leaps from it, and some creeps stop dead.',
  tidestone: 'Strips armour, and weighs flyers down.',
  burningStone: 'It never attacks, but nothing near it stays cool.',
};

let found: Set<string> | null = null;

function loadFound(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}
const foundSet = () => (found ??= loadFound());

export const isFound = (kind: string) => foundSet().has(kind);

/** Remembers a secret tower for good. Other towers are ignored. */
export function discover(kind: string): void {
  if (!TOWERS[kind]?.secret || isFound(kind)) return;
  foundSet().add(kind);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...foundSet()]));
  } catch {
    // Without storage it is still remembered until the page closes.
  }
}

export const isHidden = (kind: string) => !!TOWERS[kind]?.secret && !isFound(kind);
export const recipeName = (kind: string) => (isHidden(kind) ? 'Secret tower' : TOWERS[kind].name);
export const secretHint = (kind: string) => SECRET_HINTS[kind] ?? 'Nobody has made this one yet.';

const MARK_KEY = 'lapidary.marked';
let marked: number | null | undefined;

/** The recipe a player is working towards, or null. */
export function markedRecipe(): number | null {
  if (marked === undefined) {
    let stored: string | null = null;
    try { stored = localStorage.getItem(MARK_KEY); } catch { /* Blocked: nothing is marked. */ }
    marked = RECIPES.findIndex((r) => r.out === stored && !isHidden(r.out));
    if (marked < 0) marked = null;
  }
  return marked;
}

export function markRecipe(recipe: number | null): void {
  marked = recipe;
  try {
    if (recipe === null) localStorage.removeItem(MARK_KEY);
    else localStorage.setItem(MARK_KEY, RECIPES[recipe].out);
  } catch { /* It stays marked until the page closes. */ }
}

/** The recipe itself, and those of its special parts that are still missing. */
function leadingTo(s: GameState, recipe: number): RankedRecipe[] {
  const main = kept(s, recipe);
  const deeper = main.parts.filter((p) => p.towerId === null).flatMap((p) => RECIPES.flatMap((r, i) => (r.out === p.kind && !isHidden(p.kind) ? leadingTo(s, i) : [])));
  return [main, ...deeper];
}

/** What the marked recipe still needs, and which tower each of those goes into. */
export function partsToFind(s: GameState): Map<string, string> {
  const recipe = markedRecipe(), needed = new Map<string, string>();
  if (recipe !== null) for (const { out, parts } of leadingTo(s, recipe)) for (const p of parts) if (p.towerId === null && !needed.has(p.kind)) needed.set(p.kind, out);
  return needed;
}

/** The towers that matter to the marked recipe: kept ones that it will use, and new gems that it still needs. */
export function plannedTowers(s: GameState): Set<number> {
  const recipe = markedRecipe();
  if (recipe === null) return new Set();
  const needed = partsToFind(s), used = leadingTo(s, recipe).flatMap((r) => r.parts.flatMap((p) => p.towerId ?? []));
  return new Set([...used, ...s.towers.filter((t) => t.fresh && needed.has(t.kind)).map((t) => t.id)]);
}

/** Recipes that need this tower as a part. Undiscovered secrets are left out. */
export const recipesUsing = (kind: string): number[] =>
  RECIPES.flatMap((r, i) => (r.in.includes(kind) && !isHidden(r.out) ? [i] : []));

/** A recipe this gem would bring closer when kept, as a line of text. */
export function wanted(s: GameState, kind: string): string | null {
  const helped = RECIPES.map((r, i) => ({ out: TOWERS[r.out], in: r.in, ...progress(s, i, false) }))
    .filter((r) => r.missing < r.in.length && r.in.some((k, j) => k === kind && !r.have[j]))
    .sort((a, b) => a.missing - b.missing)[0];
  if (!helped) return null;
  const name = isHidden(helped.out.id) ? 'a secret tower' : helped.out.name;
  return helped.missing === 1 ? `Last part for ${name}` : `Helps ${name} (${helped.missing - 1} more after this)`;
}

/** How far one pool gets, with the tower for each part. */
function filled(state: GameState, recipe: number, fresh: boolean): RankedRecipe {
  const { have, missing } = progress(state, recipe, fresh), pool = poolOf(state, fresh);
  const parts = RECIPES[recipe].in.map((kind, i) => {
    if (!have[i]) return { kind, towerId: null };
    const [tower] = pool.splice(pool.findIndex((t) => t.kind === kind), 1);
    return { kind, towerId: tower.id };
  });
  return { recipe, out: RECIPES[recipe].out, hidden: false, parts, missing, fresh };
}
const kept = (state: GameState, recipe: number) => filled(state, recipe, false);

/** The recipe as the pool that gets furthest fills it. */
export function rank(state: GameState, recipe: number): RankedRecipe {
  const { out } = RECIPES[recipe];
  if (isHidden(out)) return { recipe, out, hidden: true, parts: [], missing: null, fresh: false };
  const old = kept(state, recipe), now = filled(state, recipe, true);
  return now.missing! < old.missing! ? now : old;
}

const FILTERS: Record<RecipeFilter, (r: RankedRecipe) => boolean> = {
  all: () => true,
  close: (r) => r.missing !== null && r.missing <= 1,
  started: (r) => r.missing !== null && r.missing < r.parts.length,
};

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, '').toLowerCase();
const searchText = (r: RankedRecipe) => plain([recipeName(r.out), ...r.parts.map((p) => TOWERS[p.kind].name)].join(' '));

/** Fewest missing parts first; undiscovered secrets last. Every word of the query must match a name. */
export function rankRecipes(state: GameState, filter: RecipeFilter = 'all', query = ''): RankedRecipe[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return RECIPES.map((_, i) => rank(state, i))
    .filter((r) => FILTERS[filter](r) && words.every((w) => searchText(r).includes(w)))
    .sort((a, b) => (a.missing ?? 99) - (b.missing ?? 99) || a.recipe - b.recipe);
}
