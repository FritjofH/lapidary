import './recipeBook.css';
import { RECIPES, TOWERS } from '../data/towers';
import type { GameState } from '../sim/state';
import { describeTower } from './describe';
import { h, markup } from './dom';
import { towerIcon } from './icons';
import { isHidden, markedRecipe, markRecipe, rankRecipes, recipeName, recipesUsing, secretHint, type RankedRecipe, type RecipeFilter, type RecipePart } from './recipeModel';

const FILTERS: [RecipeFilter, string][] = [['all', 'All'], ['close', 'Almost there'], ['started', 'Started']];
const EMPTY: Record<RecipeFilter, string> = {
  all: 'No recipes match.',
  close: 'Nothing is one part away yet.',
  started: 'You have no parts yet. Place some gems first.',
};

const icon = (kind: string, size: number) => markup(towerIcon(kind, size));
const isSpecial = (kind: string) => !TOWERS[kind].gem;

function statusText(r: RankedRecipe): string {
  if (r.missing === null) return 'Not found yet';
  const source = r.fresh ? 'new gems' : 'kept gems';
  if (r.missing === 0) return `Ready, from your ${source}`;
  if (r.missing === r.parts.length) return `Needs ${r.missing} parts`;
  return `${r.missing} missing, counting ${source}`;
}

export function createRecipeBook(options: { state: () => GameState; onSelect: (towerId: number) => void; /** Another recipe was marked, or none. */ onMark: () => void }) {
  let filter: RecipeFilter = 'all';
  let using: string | null = null;
  let drawn = '';
  let opener: HTMLElement | null = null;
  const expanded = new Set<number>();

  const redrawFromTop = () => { list.scrollTop = 0; draw(); };
  const search = h('input', { type: 'search', placeholder: 'Search towers and parts', 'aria-label': 'Search recipes', autocomplete: 'off', spellcheck: 'false', oninput: redrawFromTop });
  const filters = FILTERS.map(([id, label]) => h('button', { onclick: () => { filter = id; redrawFromTop(); } }, label));
  const usingBar = h('div', { class: 'using' });
  const list = h('ul', { class: 'recipes', tabindex: '-1', 'aria-label': 'Recipes' });
  const root: HTMLElement = h('aside', { class: 'book panel', hidden: true, 'aria-label': 'Recipe book', onkeydown: onKey },
    h('header', {}, h('h2', {}, 'Recipes'), h('button', { class: 'icon', 'aria-label': 'Close recipe book', onclick: () => toggle(false) }, '✕')),
    search, h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' }, ...filters), usingBar, list);

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); toggle(false); return; }
    // Space and Enter press the focused button here; they must not also start a wave.
    if (e.target === search || e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  }

  const stateKey = () => JSON.stringify(options.state().towers.map((t) => [t.id, t.kind, t.fresh]));
  const find = (key: string) => list.querySelector<HTMLElement>(`[data-key="${key}"]`);

  function draw() {
    drawn = stateKey();
    const active = document.activeElement as HTMLElement | null;
    const focusKey = active && list.contains(active) ? active.dataset.key : undefined;
    const top = list.scrollTop;
    const allowed = using === null ? null : new Set(recipesUsing(using));
    const rows = rankRecipes(options.state(), filter, search.value).filter((r) => !allowed || allowed.has(r.recipe));

    FILTERS.forEach(([id], i) => filters[i].setAttribute('aria-pressed', String(id === filter)));
    drawUsing();
    list.replaceChildren(...(rows.length ? rows.map(row) : [h('li', { class: 'empty' }, emptyText())]));

    list.scrollTop = top;
    if (focusKey) (find(focusKey) ?? list).focus({ preventScroll: true });
  }

  function drawUsing() {
    usingBar.hidden = using === null;
    // Rebuilding it for no reason would drop focus from its button.
    if (using === null || usingBar.dataset.kind === using) return;
    usingBar.dataset.kind = using;
    usingBar.replaceChildren(icon(using, 22), h('span', {}, `Made with ${TOWERS[using].name}`),
      h('button', { onclick: () => { using = null; redrawFromTop(); filters[0].focus(); } }, 'Show all'));
  }

  function emptyText() {
    const query = search.value.trim();
    if (query) return `Nothing matches “${query}”.`;
    if (using !== null && filter === 'all') return `No known recipe uses ${TOWERS[using].name}.`;
    return EMPTY[filter];
  }

  function row(r: RankedRecipe) {
    const open = expanded.has(r.recipe);
    const flip = () => { if (!expanded.delete(r.recipe)) expanded.add(r.recipe); draw(); };
    return h('li', { class: `recipe ${r.missing === 0 ? 'ready' : ''} ${r.hidden ? 'secret' : ''}` },
      h('div', { class: 'top' }, h('button', { class: 'head', 'data-key': `row-${r.recipe}`, 'aria-expanded': String(open), onclick: flip },
        r.hidden ? h('span', { class: 'unknown', 'aria-hidden': 'true' }, '?') : icon(r.out, 36),
        h('span', { class: 'name' }, recipeName(r.out), h('small', {}, statusText(r))),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, open ? '▴' : '▾')), !r.hidden && markButton(r)),
      !r.hidden && h('ul', { class: 'parts', 'aria-label': 'Parts' }, ...r.parts.map((p, i) => h('li', {}, part(p, `part-${r.recipe}-${i}`)))),
      open && (r.hidden ? h('div', { class: 'more' }, h('p', {}, secretHint(r.out))) : details(r)));
  }

  function markButton({ recipe, out }: RankedRecipe) {
    const on = markedRecipe() === recipe, flip = () => { markRecipe(on ? null : recipe); options.onMark(); draw(); };
    return h('button', { class: 'mark', 'data-key': `mark-${recipe}`, 'aria-pressed': String(on), 'aria-label': `Mark ${TOWERS[out].name}`, title: on ? 'Stop marking its gems' : 'Mark its gems, on the cards and on the board', onclick: flip }, on ? 'Marked' : 'Mark');
  }

  function part({ kind, towerId }: RecipePart, key: string) {
    const name = TOWERS[kind].name;
    if (towerId !== null)
      return h('button', { class: 'part have', 'data-key': key, title: 'Show on the map', 'aria-label': `${name}, you have it. Show on the map`, onclick: () => options.onSelect(towerId) },
        icon(kind, 20), name, h('b', { 'aria-hidden': 'true' }, '✓'));
    if (isSpecial(kind))
      return h('button', { class: 'part', 'data-key': key, title: 'Go to its recipe', 'aria-label': `${name}, missing. Go to its recipe`, onclick: () => jump(kind) },
        icon(kind, 20), name, h('span', { 'aria-hidden': 'true' }, '›'));
    return h('span', { class: 'part' }, icon(kind, 20), name, h('span', { class: 'sr' }, ', missing'));
  }

  function details(r: RankedRecipe) {
    const def = TOWERS[r.out], effects = describeTower(r.out);
    const stat = (name: string, value: string) => h('div', {}, h('dt', {}, name), h('dd', {}, value));
    // An owned part selects its tower, so its recipe needs a link of its own.
    const ownedSpecials = r.parts.filter((p) => p.towerId !== null && isSpecial(p.kind)).map((p) => p.kind);
    return h('div', { class: 'more' },
      def.damage > 0
        ? h('dl', {}, stat('Damage', String(def.damage)), stat('Seconds per attack', String(def.rate)), stat('Range', def.range > 30 ? 'Whole map' : `${def.range} cells`))
        : h('p', {}, 'Does not attack.'),
      effects.length > 0 && h('ul', { class: 'effects' }, ...effects.map((line) => h('li', {}, line))),
      links('Recipes for its parts', ownedSpecials, `made-${r.recipe}`),
      links('Used in', recipesUsing(r.out).map((i) => RECIPES[i].out), `used-${r.recipe}`));
  }

  function links(title: string, kinds: string[], key: string) {
    return kinds.length > 0 && h('div', { class: 'links' }, h('span', {}, title),
      ...[...new Set(kinds)].map((kind) => h('button', { 'data-key': `${key}-${kind}`, onclick: () => jump(kind) }, icon(kind, 18), TOWERS[kind].name)));
  }

  function jump(kind: string) {
    const target = !isHidden(kind) && rankRecipes(options.state()).find((r) => r.out === kind);
    if (!target) return;
    const key = `row-${target.recipe}`;
    if (!find(key)) { filter = 'all'; using = null; search.value = ''; }
    expanded.add(target.recipe);
    draw();
    const head = find(key);
    head?.focus({ preventScroll: true });
    head?.closest('li')?.scrollIntoView({ block: 'start' });
  }

  const isOpen = () => !root.hidden;

  function toggle(open = !isOpen()) {
    if (open === isOpen()) return;
    if (open) {
      opener = document.activeElement as HTMLElement | null;
      root.hidden = false;
      draw();
      return;
    }
    const hadFocus = root.contains(document.activeElement);
    root.hidden = true;
    if (hadFocus) opener?.focus({ preventScroll: true });
  }

  function refresh() {
    if (isOpen() && stateKey() !== drawn) draw();
  }

  function showUsing(kind: string) {
    using = kind;
    filter = 'all';
    search.value = '';
    toggle(true);
    redrawFromTop();
  }

  return { root, toggle, isOpen, refresh, showUsing };
}
