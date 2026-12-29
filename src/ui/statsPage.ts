import './endPage.css';
import './statsPage.css';
import './tabs.css';
import { TESTS } from '../data/balance';
import { DIFFICULTIES } from '../data/difficulty';
import { TOWERS } from '../data/towers';
import { KIND_INFO, type CreepKind } from '../data/waves';
import { bestEndless, bestTests, difficultyOf, history, summarize, type Played, type Ranked } from '../history';
import type { Mode } from '../mode';
import { results } from '../save';
import { h, markup, openPage } from './dom';
import { day, kills, num, outcome, percent, plural, short } from './format';
import { towerIcon } from './icons';
import { killTime, medalBadge } from './medals';

const TOP = 5;
const TABS: { mode: Mode; name: string }[] = [{ mode: 'classic', name: 'Classic' }, { mode: 'expedition', name: 'Expedition' }];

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

function difficulties(list: NonNullable<ReturnType<typeof summarize>>['byDifficulty']) {
  return h('section', {}, h('h3', {}, 'By difficulty'),
    h('ul', { class: 'lines' }, ...list.map((d) => h('li', {}, h('b', {}, DIFFICULTIES[d.difficulty].name), h('span', {}, `${num(d.wins)} won of ${num(d.games)}`)))));
}

function damageTests(games: Played[]) {
  const best = bestTests(games);
  return h('section', {}, h('h3', {}, 'Best damage tests'),
    best.length === 0 && h('p', { class: 'dim' }, `The first one comes after wave ${TESTS[0]}.`),
    h('ul', { class: 'lines' }, ...best.map((t) => h('li', {}, h('b', {}, `Wave ${t.wave}`), h('span', {}, medalBadge(t.wave, t.score), ' ', killTime(t.time) || num(t.score), h('small', {}, DIFFICULTIES[t.difficulty].name))))));
}

function totals(mode: Mode) {
  const games = history(mode), s = summarize(games), run = bestEndless(games);
  if (!s) return [h('p', { class: 'dim' }, 'Finish a game, and your statistics start here.')];
  return [
    h('dl', {}, stat('Games', num(s.games)), stat('Won', `${num(s.wins)} (${percent(s.wins / s.games)})`),
      stat('Average wave', s.averageWave.toFixed(1)), stat('Kills', num(s.kills)), run && stat('Longest endless', `Wave ${run.wave}, ${DIFFICULTIES[run.difficulty].name}`)),
    h('div', { class: 'columns' },
      ranking('Most damage', s.damage, (r) => tower(r.kind, short(r.amount))),
      ranking('Most made', s.made, (r) => tower(r.kind, `${num(r.amount)}×`)),
      ranking('Got past you', s.leaked, (r) => ({ name: KIND_INFO[r.kind as CreepKind].name, value: num(r.amount) }))),
    h('div', { class: 'columns two' }, difficulties(s.byDifficulty), damageTests(games)),
  ];
}

function bestGames(mode: Mode) {
  const list = results(mode);
  return h('section', {}, h('h3', {}, 'Best games'), list.length === 0
    ? h('p', { class: 'dim' }, 'No finished games yet. Your ten best will be listed here.')
    : h('ol', { class: 'records' }, ...list.map((r) => h('li', { class: r.won && 'won' },
      h('b', {}, outcome(r)),
      h('small', {}, `${DIFFICULTIES[difficultyOf(r)].name} · ${kills(r.kills)} · ${day(r.date)} · Seed `, h('span', { class: 'seed-number' }, String(r.seed)))))));
}

export function openStats(): () => void {
  const body = h('div', { class: 'end' });
  const show = (mode: Mode) => {
    const games = history(mode), since = games[0] && `${plural(games.length, 'game', 'games')} since ${day(games[0].date)}, on this device.`;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(TABS[i].mode === mode)));
    body.replaceChildren(h('p', { class: 'dim' }, since), ...totals(mode), bestGames(mode));
  };
  const tabs = TABS.map(({ mode, name }) => h('button', { onclick: () => show(mode) }, name));
  show('classic');
  return openPage('Statistics', h('div', { class: 'stats-page' }, h('div', { class: 'tabs' }, ...tabs), body), { width: '760px' });
}
