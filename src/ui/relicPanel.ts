import { RELICS, type RelicId } from '../data/relics';
import { GEM_NAMES } from '../data/towers';
import { veinOf } from '../sim/relics';
import type { GameState } from '../sim/state';
import { h, markup } from './dom';
import './relicPanel.css';

/** Lines on a 24 × 24 grid. */
const DRAWINGS: Record<RelicId, string> = {
  finger: 'M6 13V8M9 12V5M12 12V4M15 12V5M18 13V8M3 15v-3M6 13c-2 5 1 8 6 8s8-3 6-8',
  vein: 'M4 3l5 6-3 5 5 7M20 3l-5 7 3 4-4 7M9 9l6 1',
  glass: 'M5 4h14v8c0 5-3 7-7 9-4-2-7-4-7-9zM12 4l-2 6 4 3-3 7',
  oath: 'M5 3l14 18M19 3L5 21M3 7l4-4M17 3l4 4',
  sight: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  blood: 'M12 3c4 6 6 8 6 12a6 6 0 0 1-12 0c0-4 2-6 6-12zM12 12v6M10 15h4',
  wings: 'M12 8v12M12 9C9 4 5 4 2 6c1 5 5 7 10 6M12 9c3-5 7-5 10-3-1 5-5 7-10 6M16 2l-8 20',
  hermit: 'M12 5l3 5v9H9v-9zM3 19h18M12 2v1M5 8l1 1M19 8l-1 1',
  rough: 'M8 4h8l5 6-9 11L3 10zM3 10h18M8 4l4 17 4-17',
  pact: 'M9 3h6M10 3v6l-6 10c0 1 1 2 2 2h12c1 0 2-1 2-2L14 9V3M7 15h10',
  march: 'M4 5l7 7-7 7M12 5l7 7-7 7',
  mason: 'M3 14h18v6H3zM7 14V9h10v5M12 9V4M9 4h6',
};

export const relicIcon = (id: RelicId, size = 28) =>
  markup(`<svg class="relic-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${DRAWINGS[id]}"/></svg>`);

/** What a relic takes. Narrow Vein says which gems, so that nobody has to guess. */
export function relicCost(s: Pick<GameState, 'seed'>, id: RelicId): string {
  return id === 'vein' ? `${veinOf(s).map((g) => GEM_NAMES[g]).join(' and ')} never come again. Recipes that need them are out of reach.` : RELICS[id].costs;
}
const relicGift = (id: RelicId) => (id === 'vein' ? 'All other gems come more often.' : RELICS[id].gives);

const lines = (s: GameState, id: RelicId) => [h('span', { class: 'gives' }, relicGift(id)), h('span', { class: 'takes' }, relicCost(s, id))];

/** The relics to choose from. */
export const relicCards = (s: GameState, offer: readonly RelicId[], take: (id: RelicId) => void) => [
  h('div', { class: 'prompt panel' }, h('div', {}, h('b', {}, 'Choose a relic'), h('small', {}, 'It changes the rules for the rest of the game.'))),
  h('div', { class: 'relic-cards' }, ...offer.map((id, i) =>
    h('button', { class: 'relic panel', onclick: () => take(id) }, h('span', { class: 'top' }, relicIcon(id), h('b', {}, RELICS[id].name), h('kbd', {}, i + 1)), ...lines(s, id)))),
];

/** Relics as a list, with what they do. */
export const relicList = (s: GameState) => h('ul', { class: 'relic-list' }, ...s.expedition!.relics.map((id) => h('li', {}, relicIcon(id, 24), h('div', {}, h('b', {}, RELICS[id].name), ...lines(s, id)))));

/** The relics of this game, beside the board. Folded at first on a phone, where the board needs the room. */
export class RelicPanel {
  readonly root = h('details', { class: 'relics panel', hidden: true, open: innerWidth > 720 });

  update(s: GameState) {
    const relics = s.expedition?.relics ?? [];
    this.root.hidden = relics.length === 0;
    if (relics.length > 0) this.root.replaceChildren(h('summary', {}, h('span', {}, 'Relics'), ...relics.map((id) => relicIcon(id, 20))), relicList(s));
  }
}
