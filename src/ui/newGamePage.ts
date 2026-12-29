import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from '../data/difficulty';
import { RELIC_WAVES } from '../data/relics';
import { MODES, type Mode } from '../mode';
import { h, openPage } from './dom';
import { nameField } from './nameField';
import './newGamePage.css';

/** What was chosen last time, or `usual`. */
function lastOf<T extends string>(key: string, options: readonly T[], usual: T): T {
  try {
    return options.find((o) => o === localStorage.getItem(key)) ?? usual;
  } catch { return usual; }
}
const KEYS = { mode: 'lapidary.mode', difficulty: 'lapidary.difficulty' };
export const lastDifficulty = (): Difficulty => lastOf(KEYS.difficulty, DIFFICULTY_ORDER, 'normal');
export const lastMode = (): Mode => lastOf(KEYS.mode, MODES, 'classic');

function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Blocked: the usual one is suggested next time. */ }
}

const MODE_TEXTS: Record<Mode, { name: string; hint: string }> = {
  classic: { name: 'Classic', hint: 'The board and the rules you know.' },
  expedition: { name: 'Expedition', hint: `A new board every time, and a relic that changes the rules after waves ${RELIC_WAVES.slice(0, -1).join(', ')} and ${RELIC_WAVES.at(-1)}.` },
};

/** A set of radio buttons, so that arrows choose and Enter starts. */
function choice<T extends string>(name: string, options: readonly T[], last: T, texts: Record<T, { name: string; hint: string }>) {
  const inputs = options.map((o) => h('input', { type: 'radio', name, value: o, checked: o === last }));
  const root = h('fieldset', { class: name.toLowerCase() }, h('legend', {}, name),
    ...options.map((o, i) => h('label', {}, inputs[i], h('span', {}, h('b', {}, texts[o].name), h('small', {}, texts[o].hint)))));
  return { root, value: () => options[inputs.findIndex((input) => input.checked)], focus: () => inputs[options.indexOf(last)].focus() };
}

interface NewGame { hasSave: boolean; /** A game with hints, which are about the classic board. */ guided: boolean; onStart: (mode: Mode, difficulty: Difficulty) => void }

export function openNewGame(options: NewGame): () => void {
  const player = nameField(), mode = choice('Game', MODES, options.guided ? 'classic' : lastMode(), MODE_TEXTS), difficulty = choice('Difficulty', DIFFICULTY_ORDER, lastDifficulty(), DIFFICULTIES);
  const start = (e: Event) => {
    e.preventDefault();
    store(KEYS.mode, mode.value());
    store(KEYS.difficulty, difficulty.value());
    player.take();
    close();
    options.onStart(mode.value(), difficulty.value());
  };
  const form = h('form', { class: 'new-game', onsubmit: start },
    player.root, mode.root, difficulty.root,
    options.hasSave && h('p', { class: 'replaces' }, 'Your saved game will be replaced.'),
    h('button', { class: 'primary', type: 'submit' }, 'Start'));
  const close = openPage('New game', form, { width: '600px' });
  if (player.input.value) mode.focus(); else player.input.focus();
  return close;
}
