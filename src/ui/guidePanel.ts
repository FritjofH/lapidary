import type { Hint } from '../guide';
import { h } from './dom';
import './guidePanel.css';

/** One hint at a time, for a first game. */
export class GuidePanel {
  readonly root = h('aside', { class: 'guide panel', 'aria-label': 'Hints', 'aria-live': 'polite', hidden: true });
  private shown: string | null = null;

  constructor(private readonly skip: () => void) {}

  update(hint: Hint | null) {
    const id = hint?.id ?? null;
    if (id === this.shown) return;
    this.shown = id;
    this.root.hidden = hint === null;
    if (!hint) return;
    this.root.replaceChildren(h('h3', {}, hint.title), h('p', {}, hint.text), h('button', { onclick: this.skip }, id === 'done' ? 'Got it' : 'Skip hints'));
  }
}
