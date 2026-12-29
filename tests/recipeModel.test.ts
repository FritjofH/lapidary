import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPES, TOWERS } from '../src/data/towers';
import { newState, type GameState } from '../src/sim/state';

type Model = typeof import('../src/ui/recipeModel');
let m: Model;
let stored: Record<string, string>;

/** Discoveries are cached per module, so a fresh import stands in for a page load. */
async function reload() {
  vi.resetModules();
  m = await import('../src/ui/recipeModel');
}
beforeEach(async () => {
  stored = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; } });
  await reload();
});
afterEach(() => vi.unstubAllGlobals());

function stateWith(kept: string[], fresh: string[] = []): GameState {
  const s = newState(1);
  const add = (kind: string, isFresh: boolean) =>
    s.towers.push({ id: s.nextId++, x: 0, y: 0, kind, fresh: isFresh, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 });
  kept.forEach((k) => add(k, false));
  fresh.forEach((k) => add(k, true));
  return s;
}
const recipeOf = (out: string) => RECIPES.findIndex((r) => r.out === out);
const partsOf = (out: string) => RECIPES[recipeOf(out)].in;
const find = (s: GameState, out: string) => m.rankRecipes(s, 'all', '').find((r) => r.recipe === recipeOf(out))!;

describe('rankRecipes', () => {
  it('puts ready recipes first, then fewest missing, then data order', () => {
    const rows = m.rankRecipes(stateWith([...partsOf('jade'), ...partsOf('silver').slice(0, 2)]), 'all', '');
    expect(rows).toHaveLength(RECIPES.length);
    expect(rows.slice(0, 2).map((r) => [r.out, r.missing])).toEqual([['jade', 0], ['silver', 1]]);
    const open = rows.filter((r) => !r.hidden);
    for (let i = 1; i < open.length; i++) {
      const a = open[i - 1], b = open[i];
      expect(a.missing! < b.missing! || (a.missing === b.missing && a.recipe < b.recipe)).toBe(true);
    }
  });

  it('never mixes new gems with kept gems', () => {
    const [first, ...others] = partsOf('silver');
    const split = find(stateWith([first], others), 'silver');
    expect(split).toMatchObject({ missing: 1, fresh: true });
    expect(split.parts.map((p) => p.towerId)).toEqual([null, 2, 3]);
    expect(find(stateWith([], partsOf('silver')), 'silver')).toMatchObject({ missing: 0, fresh: true });
    expect(find(stateWith(partsOf('silver')), 'silver')).toMatchObject({ missing: 0, fresh: false });
  });

  it('filters by how close a recipe is', () => {
    const s = stateWith([...partsOf('silver').slice(0, 2), partsOf('jade')[0]]);
    expect(m.rankRecipes(s, 'close', '').map((r) => r.out)).toEqual(['silver']);
    const started = m.rankRecipes(s, 'started', '');
    expect(started.map((r) => r.out)).toContain('jade');
    expect(started.every((r) => r.parts.some((p) => p.towerId !== null))).toBe(true);
    expect(m.rankRecipes(stateWith([]), 'started', '')).toEqual([]);
  });

  it('searches names and parts, ignoring case, accents and apostrophes', () => {
    const names = (q: string) => m.rankRecipes(stateWith([]), 'all', q).map((r) => r.out);
    expect(names(' PARAIBA ')).toContain('paraiba');
    expect(names('cats eye')).toContain('catsEye');
    expect(names('perfect ruby')).toContain('bloodstone');
    expect(names('zzz')).toEqual([]);
  });
});

describe('secret towers', () => {
  it('gives nothing away before discovery', () => {
    const s = stateWith(partsOf('obsidian'));
    expect(find(s, 'obsidian')).toMatchObject({ hidden: true, parts: [], missing: null });
    expect(m.recipeName('obsidian')).toBe('Secret tower');
    expect(m.rankRecipes(s, 'close', '').some((r) => r.hidden)).toBe(false);
    expect(m.rankRecipes(s, 'all', 'obsidian')).toEqual([]);
    expect(m.rankRecipes(s, 'all', 'perfect sapphire').some((r) => r.hidden)).toBe(false);
    expect(m.recipesUsing(partsOf('obsidian')[0])).not.toContain(recipeOf('obsidian'));
  });

  it('has a hint for each that names no part', () => {
    const fallback = m.secretHint('unknown');
    for (const t of Object.values(TOWERS).filter((d) => d.secret)) {
      const hint = m.secretHint(t.id);
      expect(hint, t.id).not.toBe(fallback);
      expect(hint).not.toMatch(/sapphire|diamond|opal|emerald|amethyst|aquamarine|ruby|topaz|perfect|flawless/i);
    }
  });

  it('shows the recipe once found, also after a reload', async () => {
    m.discover('obsidian');
    await reload();
    expect(m.isFound('obsidian')).toBe(true);
    expect(find(stateWith(partsOf('obsidian')), 'obsidian')).toMatchObject({ hidden: false, missing: 0 });
    expect(m.recipesUsing(partsOf('obsidian')[0])).toContain(recipeOf('obsidian'));
    expect(JSON.parse(stored['lapidary.found'])).toEqual(['obsidian']);
  });

  it('is named on a gem that helps build it once it was found', () => {
    const [first, ...rest] = partsOf('obsidian'), s = stateWith(rest);
    expect(m.wanted(s, first)).toBe('Last part for a secret tower');
    m.discover('obsidian');
    expect(m.wanted(s, first)).toBe(`Last part for ${TOWERS.obsidian.name}`);
  });
  it('ignores towers that are not secret', () => {
    m.discover('silver');
    m.discover('nonsense');
    expect(stored).toEqual({});
  });

  it('works when storage throws or holds rubbish', async () => {
    const fail = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
    await reload();
    expect(m.isFound('agate')).toBe(false);
    m.discover('agate');
    expect(m.isFound('agate')).toBe(true);
    vi.stubGlobal('localStorage', { getItem: () => '{oops', setItem: fail });
    await reload();
    expect(m.isFound('agate')).toBe(false);
  });
});

describe('recipesUsing', () => {
  it('lists every recipe a tower goes into', () => {
    expect(m.recipesUsing('silver').map((i) => RECIPES[i].out)).toEqual(['silverKnight', 'hugePinkDiamond']);
    expect(m.recipesUsing('kohinoor')).toEqual([]);
  });
});

describe('a marked recipe', () => {
  const [first, second] = partsOf('silver');

  it('marks the new gems that it still needs, and the kept ones it will use', () => {
    const s = stateWith([first, 'Y5'], [second, first, 'Y4']);
    m.markRecipe(recipeOf('silver'));
    expect([...m.plannedTowers(s)]).toEqual([1, 3]);
    expect(m.partsToFind(s).get(second)).toBe('silver');
    expect(m.partsToFind(s).has(first)).toBe(false);
  });

  it('looks into the special towers that it needs', () => {
    const big = RECIPES.findIndex((r) => !TOWERS[r.out].secret && r.in.includes('silver'));
    m.markRecipe(big);
    const open = m.partsToFind(stateWith([]));
    for (const kind of partsOf('silver')) expect(open.has(kind), kind).toBe(true);
    // Once Silver is there, its own gems do not matter any more, unless the recipe asks for them itself.
    const later = m.partsToFind(stateWith(['silver']));
    for (const [kind, out] of later) expect(out, kind).not.toBe('silver');
  });

  it('marks nothing without one', () => {
    expect(m.markedRecipe()).toBeNull();
    expect(m.plannedTowers(stateWith([first], [second])).size).toBe(0);
    expect(m.partsToFind(stateWith([first])).size).toBe(0);
  });

  it('is remembered, and forgotten on request', async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; }, removeItem: (k: string) => { delete stored[k]; } });
    m.markRecipe(recipeOf('jade'));
    await reload();
    expect(m.markedRecipe()).toBe(recipeOf('jade'));
    m.markRecipe(null);
    await reload();
    expect(m.markedRecipe()).toBeNull();
  });

  it('never gives a secret away', async () => {
    const secret = RECIPES.find((r) => TOWERS[r.out].secret)!.out;
    for (const text of [secret, 'nonsense', '']) {
      stored['lapidary.marked'] = text;
      await reload();
      expect(m.markedRecipe(), text).toBeNull();
    }
  });
});
