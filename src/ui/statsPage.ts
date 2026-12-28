import './endPage.css';
import './statsPage.css';
import { TOWERS } from '../data/towers';
import { KIND_INFO, WAVES, type CreepKind } from '../data/waves';
import { history, summarize, type Ranked } from '../history';
import { results } from '../save';
import { h, markup, openPage } from './dom';
import { day, kills, num, outcome, percent, plural, short } from './format';
import { towerIcon } from './icons';

const TOP = 5;

const stat = (name: string, value: string) => h('div', {}, h('dt', {}, name), h('dd', {}, value));

function ranking(title: string, list: Ranked[], row: (r: Ranked) => { name: string; value: string; icon?: Element }) {
  return h('section', {}, h('h3', {}, title),
    list.length === 0 && h('p', { class: 'dim' }, 'Nothing yet.'),
    h('ol', { class: 'towers' }, ...list.slice(0, TOP).map((r) => {
      const { name, value, icon } = row(r);
      return h('li', {}, icon, h('div', { class: 'tower' },
        h('div', { class: 'line' }, h('b', {}, name), h('span', {}, value)),
        h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${r.share * 100}%` }))));
    })));
}

const tower = (kind: string, value: string) => ({ name: TOWERS[kind].name, value, icon: markup(towerIcon(kind, 32)) });

function totals() {
  const s = summarize(history());
  if (!s) return [h('p', { class: 'dim' }, 'Finish a game, and your statistics start here.')];
  return [
    h('dl', {}, stat('Games', num(s.games)), stat('Won', `${num(s.wins)} (${percent(s.wins / s.games)})`),
      stat('Average wave', `${s.averageWave.toFixed(1)} of ${WAVES.length}`), stat('Kills', num(s.kills))),
    h('div', { class: 'columns' },
      ranking('Most damage', s.damage, (r) => tower(r.kind, short(r.amount))),
      ranking('Most made', s.made, (r) => tower(r.kind, `${num(r.amount)}×`)),
      ranking('Got past you', s.leaked, (r) => ({ name: KIND_INFO[r.kind as CreepKind].name, value: num(r.amount) }))),
  ];
}

function bestGames() {
  const list = results();
  return h('section', {}, h('h3', {}, 'Best games'), list.length === 0
    ? h('p', { class: 'dim' }, 'No finished games yet. Your ten best will be listed here.')
    : h('ol', { class: 'records' }, ...list.map((r) => h('li', { class: r.won && 'won' },
      h('b', {}, outcome(r)),
      h('small', {}, `${kills(r.kills)} · ${day(r.date)} · Seed `, h('span', { class: 'seed-number' }, String(r.seed)))))));
}

export function openStats(): () => void {
  const games = history(), since = games[0] && `${plural(games.length, 'game', 'games')} since ${day(games[0].date)}, on this device.`;
  return openPage('Statistics', h('div', { class: 'end' }, since && h('p', { class: 'dim' }, since), ...totals(), bestGames()), { width: '760px' });
}
