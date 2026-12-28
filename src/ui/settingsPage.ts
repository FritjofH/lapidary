import { audio } from '../audio';
import { changeSettings, onSettings, settings, type Settings } from '../settings';
import { h, openPage } from './dom';
import './settingsPage.css';

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];

/** A control, and how to bring it back in line when a setting changes elsewhere, such as the M key. */
interface Control { element: HTMLElement; sync: () => void }

const QUALITIES: [Settings['quality'], string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const KEYS: [string[], string][] = [
  [['Click'], 'Place a gem or select a tower'],
  [['Drag'], 'Move the view'],
  [['Right-drag'], 'Turn the view'],
  [['Wheel'], 'Zoom'],
  [['W', 'A', 'S', 'D'], 'Move the view (or arrow keys)'],
  [['Space'], 'Start the wave'],
  [['1', '–', '5'], 'Pick a new gem'],
  [['K'], 'Keep the picked gem'],
  [['B'], 'Recipe book'],
  [['P'], 'Pause'],
  [['F'], 'Speed'],
  [['M'], 'Mute'],
  [['Esc'], 'Close'],
];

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

function qualityChoice(): Control {
  const inputs = QUALITIES.map(([value]) =>
    h('input', { type: 'radio', name: 'setting-quality', value, onchange: () => changeSettings({ quality: value }) }));
  const choices = QUALITIES.map(([, label], i) => h('label', {}, inputs[i], h('span', {}, label)));
  const element = h('fieldset', { class: 'setting segments' },
    h('legend', {}, 'Quality'), h('div', {}, ...choices), h('p', {}, 'Choose a lower setting if the game stutters.'));
  return { element, sync: () => { for (const input of inputs) input.checked = input.value === settings.quality; } };
}

function keyList() {
  return h('dl', { class: 'keys' }, ...KEYS.map(([keys, action]) =>
    h('div', {}, h('dt', {}, ...keys.map((key) => (key === '–' ? key : h('kbd', {}, key)))), h('dd', {}, action))));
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
    qualityChoice(), toggle('screenShake', 'Screen shake'),
    toggle('showPath', 'Path arrows'), toggle('damageNumbers', 'Damage numbers'),
  ];
  const play = [toggle('autoStart', 'Start the wave as soon as a gem is kept')];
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
