import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from '../data/difficulty';
import { h, openPage } from './dom';
import { nameField } from './nameField';
import './newGamePage.css';

const KEY = 'lapidary.difficulty';

/** The level chosen last time, or Normal. */
export function lastDifficulty(): Difficulty {
  try {
    return DIFFICULTY_ORDER.find((d) => d === localStorage.getItem(KEY)) ?? 'normal';
  } catch { return 'normal'; }
}

function storeDifficulty(d: Difficulty) {
  try { localStorage.setItem(KEY, d); } catch { /* Blocked: Normal is suggested next time. */ }
}

/** Asks for a difficulty. Radio buttons in a form, so arrows choose and Enter starts. */
export function openNewGame(options: { hasSave: boolean; onStart: (d: Difficulty) => void }): () => void {
  const last = lastDifficulty(), player = nameField();
  const inputs = DIFFICULTY_ORDER.map((d) => h('input', { type: 'radio', name: 'difficulty', value: d, checked: d === last }));
  const start = (e: Event) => {
    e.preventDefault();
    const chosen = DIFFICULTY_ORDER[inputs.findIndex((input) => input.checked)];
    storeDifficulty(chosen);
    player.take();
    close();
    options.onStart(chosen);
  };
  const form = h('form', { class: 'new-game', onsubmit: start },
    player.root,
    h('fieldset', {}, h('legend', {}, 'Difficulty'),
      ...DIFFICULTY_ORDER.map((d, i) => h('label', {}, inputs[i], h('span', {}, h('b', {}, DIFFICULTIES[d].name), h('small', {}, DIFFICULTIES[d].hint))))),
    options.hasSave && h('p', { class: 'replaces' }, 'Your saved game will be replaced.'),
    h('button', { class: 'primary', type: 'submit' }, 'Start'));
  const close = openPage('New game', form, { width: '460px' });
  (player.input.value ? inputs[DIFFICULTY_ORDER.indexOf(last)] : player.input).focus();
  return close;
}
