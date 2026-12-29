import { MAX_MVP } from '../data/balance';
import { TOWERS } from '../data/towers';
import type { GameState, Tower } from '../sim/state';
import { h, markup } from './dom';
import { kills, num, percent } from './format';
import { towerIcon } from './icons';

export interface Award { title: string; text: string; kind: string }

/** Shorter runs without a leak are nothing special. */
const CLEAN_RUN = 5;

const highest = (towers: Tower[], of: (t: Tower) => number) =>
  towers.reduce<Tower | null>((best, t) => (of(t) > (best ? of(best) : 0) ? t : best), null);

/** What stood out in a game. Each award is left out when nobody earned it. */
export function awards({ towers, feats }: GameState): Award[] {
  const { strike, luck, cleanest } = feats, hunter = highest(towers, (t) => t.kills), star = highest(towers, (t) => t.mvp);
  const name = (kind: string) => TOWERS[kind].name;
  return [
    hunter && { title: 'Most kills', kind: hunter.kind, text: `${name(hunter.kind)}, ${kills(hunter.kills)}` },
    strike && { title: 'Best wave', kind: strike.kind, text: `${name(strike.kind)}, ${num(strike.amount)} damage in wave ${strike.wave}` },
    star && { title: 'Star tower', kind: star.kind, text: `${name(star.kind)}, MVP ${star.mvp} of ${MAX_MVP}` },
    luck && { title: 'Luckiest gem', kind: luck.kind, text: `${name(luck.kind)} in wave ${luck.wave}, a ${percent(luck.chance / 100)} chance` },
    cleanest >= CLEAN_RUN && { title: 'Tight maze', kind: 'D6', text: `${cleanest} waves in a row without a leak` },
  ].filter((a) => a !== null && a !== false);
}

export function awardList(state: GameState) {
  const list = awards(state);
  return list.length > 0 && h('section', {}, h('h3', {}, 'Awards'),
    h('ul', { class: 'awards' }, ...list.map((a) => h('li', {}, markup(towerIcon(a.kind, 32)), h('div', {}, h('b', {}, a.title), h('small', {}, a.text))))));
}
