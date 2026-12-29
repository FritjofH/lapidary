import { keyRows } from '../keys';
import { audio } from '../audio';
import { changeSettings, onSettings, settings, type Settings } from '../settings';
import { h, openPage } from './dom';
import './settingsPage.css';

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];

/** A control, and how to bring it back in line when a setting changes elsewhere, such as the M key. */
interface Control { element: HTMLElement; sync: () => void }

const QUALITY = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as const;
const RATE = [['saving', 'Saver'], ['smooth', 'Smooth'], ['full', 'No limit']] as const;

function slider(key: KeysOf<number>, label: string): Control {
  const id = `setting-${key}`;
  const output = h('output', { for: id });
  const input = h('input', {
    id, type: 'range', min: 0, max: 100, step: 5,
    oninput: () => changeSettings({ [key]: Number(input.value) / 100 }),
    onchange: () => { if (key === 'sound') audio.play('keep'); },
  });
  const sync = () => {
    const percent = Math.round(settings[key] * 100);
    input.value = String(percent);
    input.setAttribute('aria-valuetext', `${percent}%`);
    output.value = `${percent}%`;
  };
  return { element: h('div', { class: 'setting slider' }, h('label', { for: id }, label), input, output), sync };
}

function toggle(key: KeysOf<boolean>, label: string): Control {
  const input = h('input', { type: 'checkbox', onchange: () => changeSettings({ [key]: input.checked }) });
  return { element: h('label', { class: 'setting toggle' }, label, input), sync: () => { input.checked = settings[key]; } };
}

function choice<K extends 'quality' | 'rate'>(key: K, title: string, options: readonly (readonly [Settings[K], string])[], hint: string): Control {
  const inputs = options.map(([value]) =>
    h('input', { type: 'radio', name: `setting-${key}`, value, onchange: () => changeSettings({ [key]: value }) }));
  const choices = options.map(([, label], i) => h('label', {}, inputs[i], h('span', {}, label)));
  const element = h('fieldset', { class: 'setting segments' }, h('legend', {}, title), h('div', {}, ...choices), h('p', {}, hint));
  return { element, sync: () => { for (const input of inputs) input.checked = input.value === settings[key]; } };
}

function keyList() {
  return h('dl', { class: 'keys' }, ...keyRows().map(({ keys, text }) =>
    h('div', {}, h('dt', {}, ...keys.map((key) => h('kbd', {}, key))), h('dd', {}, text))));
}

function abandonButton(abandon: () => void) {
  let armed = false;
  const arm = (on: boolean) => {
    armed = on;
    button.textContent = on ? 'Click again to abandon' : 'Abandon game';
    button.classList.toggle('armed', on);
  };
  const button = h('button', { class: 'abandon', onclick: () => (armed ? abandon() : arm(true)), onblur: () => arm(false) }, 'Abandon game');
  return h('div', { class: 'setting-end', 'aria-live': 'polite' }, button);
}

const group = (title: string, ...children: (Node | null)[]) => h('section', {}, h('h3', {}, title), ...children);

/** Abandoning closes the page first, so onClose runs before onAbandon. */
export function openSettings({ onClose, onAbandon }: { onClose?: () => void; onAbandon?: () => void } = {}): () => void {
  const sound = [slider('sound', 'Effects'), slider('music', 'Music'), toggle('muted', 'Mute everything')];
  const graphics = [
    choice('quality', 'Quality', QUALITY, 'Choose a lower setting if the game stutters.'),
    choice('rate', 'Motion', RATE, 'Saver makes a battery last longer. No limit follows your screen and uses the most.'),
    toggle('screenShake', 'Screen shake'),
    toggle('showPath', 'Path arrows'), toggle('damageNumbers', 'Damage numbers'), toggle('meter', 'Damage meter'),
  ];
  const play = [toggle('autoStart', 'Start the wave as soon as a gem is kept'), toggle('pointers', 'Show where teammates point, and their pings')];
  const sync = () => { for (const control of [...sound, ...graphics, ...play]) control.sync(); };
  const elements = (controls: Control[]) => controls.map((c) => c.element);

  const content = h('div', { class: 'settings' },
    group('Sound', ...elements(sound)),
    group('Graphics', ...elements(graphics)),
    group('Play', ...elements(play)),
    group('Controls', keyList()),
    onAbandon && abandonButton(() => { close(); onAbandon(); }));

  sync();
  const stopSync = onSettings(sync);
  const close = openPage('Settings', content, { width: '560px', onClose: () => { stopSync(); onClose?.(); } });
  return close;
}
