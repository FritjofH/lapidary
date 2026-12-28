import './endPage.css';
import { CASTLE_HP, MAX_MVP } from '../data/balance';
import { TOWERS } from '../data/towers';
import { WAVES } from '../data/waves';
import { recordResult, results, type Result } from '../save';
import type { GameState, Tower } from '../sim/state';
import { h, markup, openPage } from './dom';
import { towerIcon } from './icons';

const TOP_TOWERS = 5;

const num = (n: number) => Math.round(n).toLocaleString('en-GB');
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const kills = (n: number) => plural(n, 'kill', 'kills');
const percent = (share: number) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const outcome = (r: Result) => (r.won ? `Won with ${num(r.castle)} vault HP` : `Reached wave ${r.wave}`);

const stat = (name: string, value: string) => h('div', {}, h('dt', {}, name), h('dd', {}, value));

function towerRow(t: Tower, total: number) {
  const share = t.totalDamage / total;
  return h('li', {},
    markup(towerIcon(t.kind, 36)),
    h('div', { class: 'tower' },
      h('div', { class: 'line' }, h('b', {}, TOWERS[t.kind].name), h('span', {}, percent(share))),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${share * 100}%` })),
      h('small', {}, `${num(t.totalDamage)} damage · ${kills(t.kills)} · MVP ${t.mvp} of ${MAX_MVP}`)));
}

function bestTowers(s: GameState) {
  const total = s.towers.reduce((sum, t) => sum + t.totalDamage, 0);
  const top = s.towers.filter((t) => t.totalDamage > 0).sort((a, b) => b.totalDamage - a.totalDamage).slice(0, TOP_TOWERS);
  return h('section', {},
    h('h3', {}, 'Best towers'),
    top.length === 0
      ? h('p', { class: 'dim' }, 'No tower dealt any damage.')
      : h('p', { class: 'dim' }, 'Share of all damage by the towers still standing.'),
    top.length > 0 && h('ol', { class: 'towers' }, ...top.map((t) => towerRow(t, total))));
}

function summary(s: GameState) {
  const { record, best } = recordResult(s), top = results()[0];
  const line = record.won
    ? `You held all ${WAVES.length} waves.`
    : `Wave ${s.wave} of ${WAVES.length} broke through.`;
  return h('div', { class: 'summary', tabindex: -1 },
    h('p', { class: 'lead' }, line),
    best ? h('p', { class: 'best' }, 'Your best game yet') : top && h('p', { class: 'dim' }, `Your best: ${outcome(top)}, ${kills(top.kills)}`));
}

export function openEnd(state: GameState, actions: { onAgain: () => void; onMenu: () => void }): () => void {
  const won = state.phase === 'won';
  let next = actions.onMenu;
  const top = summary(state);
  const content = h('div', { class: `end ${won ? 'won' : 'lost'}` },
    top,
    h('dl', {},
      stat('Wave reached', `${state.wave} of ${WAVES.length}`), stat('Kills', num(state.kills)),
      stat('Leaks', num(state.leaks)), stat('Vault left', `${num(state.castle)} of ${CASTLE_HP}`)),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => { next = actions.onAgain; close(); } }, won ? 'Play again' : 'Try again'),
      h('button', { onclick: () => close() }, 'Main menu')),
    bestTowers(state),
    h('p', { class: 'dim seed' }, 'Seed ', h('span', {}, String(state.seed))));
  const close = openPage(won ? 'The vault is safe' : 'The vault has fallen', content, { width: '560px', onClose: () => next() });
  // A key still held from the fight must not press a button here.
  top.focus();
  return close;
}

export function openRecords(): () => void {
  const list = results();
  const content = list.length === 0
    ? h('p', { class: 'dim' }, 'No finished games yet. Your ten best will be listed here.')
    : h('ol', { class: 'records' }, ...list.map((r) => h('li', { class: r.won && 'won' },
      h('b', {}, outcome(r)),
      h('small', {}, `${kills(r.kills)} · ${day(r.date)} · Seed `, h('span', { class: 'seed-number' }, String(r.seed))))));
  return openPage('Personal records', h('div', { class: 'end' }, content), { width: '480px' });
}
