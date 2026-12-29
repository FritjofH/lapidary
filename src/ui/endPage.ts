import './endPage.css';
import { MAX_MVP } from '../data/balance';
import { DIFFICULTIES } from '../data/difficulty';
import { TOWERS } from '../data/towers';
import { KIND_INFO, WAVES } from '../data/waves';
import { bestEndless, history, testResults } from '../history';
import { modeOf } from '../mode';
import { vaultOf } from '../sim/relics';
import { players } from '../sim/seats';
import { recordResult, results } from '../save';
import type { GameState, Tower } from '../sim/state';
import { h, markup, openPage } from './dom';
import { tries } from '../daily';
import { awardList } from './awards';
import { dailyLine } from './dailyPage';
import { kills, num, outcome, percent } from './format';
import { towerIcon } from './icons';
import { killTime, medalBadge } from './medals';
import { relicList } from './relicPanel';

const TOP_TOWERS = 5;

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

/** An endless game is measured against the longest one before it. */
function endlessSummary(s: GameState) {
  const held = s.wave - 1, past = held - WAVES.length, before = bestEndless(history(modeOf(s)), s.seed);
  return h('div', { class: 'summary', tabindex: -1 },
    h('p', { class: 'lead' }, past === 0 ? 'You won, and fell in the first endless wave.' : `You held ${held} waves, ${past} of them after ${KIND_INFO.final.name}.`),
    s.wave > (before?.wave ?? 0) ? h('p', { class: 'best' }, 'Your longest endless game yet') : h('p', { class: 'dim' }, `Your longest: wave ${before!.wave}`));
}

function verdict(s: GameState) {
  if (s.phase === 'won') return `${KIND_INFO.final.name} has fallen. You held all ${WAVES.length} waves.`;
  return s.wave === WAVES.length ? `${KIND_INFO.final.name} reached the vault, one fight short of victory.` : `Wave ${s.wave} of ${WAVES.length} broke through.`;
}

/** Games together are not compared with those a player won alone. */
const teamSummary = (s: GameState) => h('div', { class: 'summary', tabindex: -1 }, h('p', { class: 'lead' }, s.endless ? `Your team held ${s.wave - 1} waves.` : verdict(s)));

function summary(s: GameState) {
  const { best } = recordResult(s), top = results(modeOf(s))[0];
  return h('div', { class: 'summary', tabindex: -1 },
    h('p', { class: 'lead' }, verdict(s)),
    best ? h('p', { class: 'best' }, 'Your best game yet') : top && h('p', { class: 'dim' }, `Your best: ${outcome(top)}, ${kills(top.kills)}`));
}

function damageTests(s: GameState) {
  return h('section', {}, h('h3', {}, 'Damage tests'),
    h('ul', { class: 'tests' }, ...testResults(s).map(({ wave, score, time, best }) =>
      h('li', {}, h('b', {}, `Wave ${wave}`), medalBadge(wave, score), best && h('span', { class: 'best' }, 'New best'), h('span', { class: 'score' }, killTime(time) || num(score))))));
}

/** Without `onAgain` there is no second try, as in a race, whose standings then go in `standings`. */
interface EndActions { onAgain?: () => void; /** The same board with other gems. */ onSameBoard?: () => void; standings?: HTMLElement; /** What the toplist said. */ toplist?: Promise<string>; onMenu: () => void; onEndless: () => void }

/** The latest try, ready to send to a friend. */
function dailyResult(date: string) {
  const games = tries(date), last = games.at(-1);
  if (!last) return false;
  const line = dailyLine(date, last, games.length);
  const copy = h('button', { onclick: () => { navigator.clipboard.writeText(line).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Could not copy'; }); } }, 'Copy result');
  return h('section', { class: 'daily' }, h('p', { class: 'seed-number' }, line), copy);
}

function placeLine(answer: Promise<string>) {
  const line = h('p', { class: 'best', role: 'status' });
  void answer.then((text) => { line.textContent = text; });
  return line;
}

function choices({ phase, endless }: GameState, actions: EndActions, press: (run: () => void) => void) {
  const won = phase === 'won';
  const button = (label: string, run: () => void, primary = false) => h('button', { class: primary && 'primary', onclick: () => press(run) }, label);
  return h('div', {},
    h('div', { class: 'actions' },
      won && button('Keep going', actions.onEndless, true),
      actions.onAgain && button(won || endless ? 'Play again' : 'Try again', actions.onAgain, !won), actions.onSameBoard && button('Same board again', actions.onSameBoard), button('Main menu', actions.onMenu)),
    won && h('p', { class: 'dim' }, 'Your win is safe. Keep going in endless mode, where every wave is tougher, and see how far this maze gets.'));
}

const relicsTaken = (s: GameState) => s.expedition !== undefined && s.expedition.relics.length > 0 && h('section', {}, h('h3', {}, 'Your relics'), relicList(s));
const kindOf = (s: GameState) => `${s.expedition ? 'Expedition · ' : ''}${DIFFICULTIES[s.difficulty].name}`;

/** Returns a function that closes the page and does nothing else. */
export function openEnd(state: GameState, actions: EndActions): () => void {
  const won = state.phase === 'won';
  let next = actions.onMenu;
  const top = players(state) > 1 ? teamSummary(state) : state.endless ? endlessSummary(state) : summary(state);
  const press = (run: () => void) => { next = run; close(); };
  const content = h('div', { class: `end ${won ? 'won' : 'lost'}` },
    top,
    actions.toplist && placeLine(actions.toplist),
    actions.standings,
    h('dl', {},
      stat('Wave reached', state.endless ? String(state.wave) : `${state.wave} of ${WAVES.length}`), stat('Kills', num(state.kills)),
      stat('Leaks', num(state.leaks)), stat('Vault left', `${num(state.castle)} of ${vaultOf(state)}`)),
    choices(state, actions, press),
    state.daily !== null && dailyResult(state.daily),
    relicsTaken(state),
    awardList(state),
    bestTowers(state),
    state.tests.length > 0 && damageTests(state),
    h('p', { class: 'dim seed' }, `${kindOf(state)} · Seed `, h('span', {}, String(state.seed))));
  const close = openPage(won ? 'The vault is safe' : 'The vault has fallen', content, { width: '560px', onClose: () => next() });
  // A key still held from the fight must not press a button here.
  top.focus();
  return () => press(() => {});
}
