import { medalFor, MEDALS, TESTS, type Medal } from '../data/balance';
import { h } from './dom';
import { num } from './format';
import './medals.css';

const NAMES: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
const RANKS = Object.keys(NAMES) as Medal[];

const badge = (medal: Medal) => h('span', { class: `medal ${medal}` }, NAMES[medal]);

/** The medal a score earned in the test after `wave`, or null. */
export function medalBadge(wave: number, score: number) {
  const medal = medalFor(TESTS.indexOf(wave), score);
  return medal && badge(medal);
}

/** How fast the colossus was killed, if it was. */
export const killTime = (time?: number) => (time === undefined ? '' : `killed in ${num(time)} s`);

/** What each medal takes, and the gold it pays. */
export const medalTable = () => h('table', { class: 'medals' },
  h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'After wave'), ...RANKS.map((m) => h('th', { scope: 'col' }, badge(m))))),
  h('tbody', {}, ...TESTS.map((wave, i) => h('tr', {}, h('th', { scope: 'row' }, wave),
    ...RANKS.map((m) => h('td', {}, m === 'gold' ? `Kill it (${num(MEDALS[i][m].score)})` : num(MEDALS[i][m].score), h('small', {}, `${MEDALS[i][m].gold} gold`)))))));
