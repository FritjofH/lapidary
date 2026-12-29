import { TOWERS } from '../data/towers';
import type { GameState } from '../sim/state';
import { h, markup } from './dom';
import { towerIcon } from './icons';
import { markedRecipe, markRecipe, rank } from './recipeModel';
import './planPanel.css';

export interface PlanActions { select(id: number): void; openBook(): void; marked(): void }

/** The marked recipe beside the board: which parts are there, and which are still to be found. */
export class PlanPanel {
  readonly root = h('aside', { class: 'plan panel', 'aria-label': 'Marked recipe', hidden: true });

  constructor(private readonly on: PlanActions) {}

  update(s: GameState) {
    const recipe = markedRecipe();
    this.root.hidden = recipe === null;
    if (recipe === null) return;
    const { out, parts } = rank(s, recipe), { name } = TOWERS[out];
    this.root.replaceChildren(
      h('div', { class: 'head' }, markup(towerIcon(out, 26)), h('button', { class: 'name', title: 'Recipe book', onclick: () => this.on.openBook() }, name),
        h('button', { class: 'icon', 'aria-label': `Stop marking ${name}`, onclick: () => { markRecipe(null); this.on.marked(); } }, '✕')),
      h('ul', {}, ...parts.map(({ kind, towerId }) => h('li', {}, towerId === null
        ? h('span', { title: 'Still to be found' }, markup(towerIcon(kind, 20)), TOWERS[kind].name)
        : h('button', { title: 'Show on the map', onclick: () => this.on.select(towerId) }, markup(towerIcon(kind, 20)), TOWERS[kind].name, h('b', { 'aria-label': 'you have it' }, '✓'))))));
  }
}
