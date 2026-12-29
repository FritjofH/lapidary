import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from '../data/difficulty';
import { createRoom, Link } from '../net/link';
import { forgetSeat } from '../net/me';
import { MOST_PLAYERS, readCode, type Mode, type RoomInfo } from '../net/messages';
import { h, openPage } from './dom';
import { nameField } from './nameField';
import { lastDifficulty } from './newGamePage';
import './newGamePage.css';
import './roomPage.css';

const MODES: { mode: Mode; name: string; hint: string }[] = [
  { mode: 'vs', name: 'Race', hint: 'Everyone builds their own maze with the same gems. Whoever gets furthest wins.' },
  { mode: 'coop', name: 'Together', hint: 'One maze and one vault for all. Everyone has gems, gold and odds of their own, against tougher creatures.' },
];

const ATTACKS_HINT = 'Pay gold to send extra creatures at each other. These races are not on the toplist.';

/** The address that brings a friend straight to a room. */
export const inviteLink = (code: string) => `${location.origin}${location.pathname}#${code}`;
export const invitedTo = () => readCode(location.hash);
const showInAddress = (code: string | null) => history.replaceState(null, '', code ? `#${code}` : location.pathname + location.search);
const leaveAddress = () => showInAddress(null);

/** Gives up the seat in a room for good. */
export function leaveRoom(link: Link) {
  link.send({ t: 'leave' });
  link.close();
  forgetSeat(link.code);
  leaveAddress();
}

function copyButton(text: string) {
  const button = h('button', { type: 'button', onclick: () => { navigator.clipboard.writeText(text).then(() => { button.textContent = 'Copied'; }, () => { button.textContent = 'Could not copy'; }); } }, 'Copy link');
  return button;
}

/** Names, and who can start. */
function lobby(room: RoomInfo, you: number, link: Link) {
  const start = () => link.send({ t: 'start' }), remove = (seat: number) => h('button', { type: 'button', onclick: () => link.send({ t: 'remove', seat }) }, 'Remove');
  const { players } = room, alone = players.length < 2, { name } = MODES.find((m) => m.mode === room.mode)!;
  const kind = room.attacks ? `${name} with attacks` : name;
  return [
    h('div', { class: 'code' }, h('small', {}, 'Tell your friends this code'), h('output', {}, room.code), copyButton(inviteLink(room.code))),
    h('p', {}, `${kind} · ${DIFFICULTIES[room.difficulty].name}`),
    room.attacks ? h('p', { class: 'dim' }, ATTACKS_HINT) : '',
    h('ol', { class: 'players', 'aria-label': 'Players' }, ...players.map((p) => h('li', {}, h('b', {}, p.name), p.seat === you ? h('small', {}, 'You') : you === 0 && remove(p.seat)))),
    you === 0
      ? h('button', { class: 'primary', type: 'button', disabled: alone, onclick: start }, alone ? 'Waiting for someone to join' : `Start with ${players.length} players`)
      : h('p', { class: 'dim' }, `${players[0].name} starts the game when everyone is here. There is room for ${MOST_PLAYERS}.`),
  ];
}

export interface TogetherOptions { code: string | null; onStart: (link: Link) => void }

/** Creates a room or joins one, and waits there until the game starts. */
export function openTogether({ code, onStart }: TogetherOptions): () => void {
  let link: Link | null = null, started = false;
  const root = h('div', { class: 'new-game together' });

  const show = (room: RoomInfo, you: number) => {
    if (room.started) { started = true; close(); onStart(link!); return; }
    root.replaceChildren(...lobby(room, you, link!));
  };
  const enter = async (find: () => Promise<string>, name: string) => {
    link = await Link.join(await find(), name);
    if (!root.isConnected) { link.close(); return; }
    showInAddress(link.code);
    link.listener = { room: show, gone: (why) => { form.say(why); link = null; leaveAddress(); root.replaceChildren(form.root); } };
    show(link.room!, link.you);
  };
  const form = entrance(code, enter);
  root.append(form.root);
  const close = openPage('Play together', root, { width: '480px', onClose: () => { if (!started) { link?.send({ t: 'leave' }); link?.close(); if (link) leaveAddress(); } } });
  form.focus();
  return close;
}

type Enter = (find: () => Promise<string>, name: string) => Promise<void>;

const choose = (what: string, chosen: boolean, run: () => void) => h('button', { type: 'button', class: chosen && 'primary', onclick: run }, what);

/** Race or together, and for a race whether it has attacks. */
function kindOfGame() {
  const modes = MODES.map((m, i) => h('input', { type: 'radio', name: 'mode', value: m.mode, checked: i === 0 }));
  const attacks = h('input', { type: 'checkbox', name: 'attacks' });
  const attackRow = h('label', { class: 'attacks' }, attacks, h('span', {}, h('b', {}, 'Attacks'), h('small', {}, ATTACKS_HINT)));
  const mode = () => MODES[modes.findIndex((m) => m.checked)].mode;
  const root = h('fieldset', { onchange: () => { attackRow.hidden = mode() !== 'vs'; } }, h('legend', {}, 'Kind of game'),
    ...MODES.flatMap((m, i) => [h('label', {}, modes[i], h('span', {}, h('b', {}, m.name), h('small', {}, m.hint))), m.mode === 'vs' && attackRow]));
  return { root, mode, attacks: () => mode() === 'vs' && attacks.checked };
}

function entrance(code: string | null, enter: Enter) {
  const player = nameField(), problem = h('p', { class: 'replaces', role: 'alert' });
  const codeInput = h('input', { class: 'text', type: 'text', name: 'code', placeholder: 'RUBY-482107', value: code ?? '', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Code' });
  const level = h('select', { name: 'difficulty', 'aria-label': 'Difficulty' }, ...DIFFICULTY_ORDER.map((d) => h('option', { value: d, selected: d === lastDifficulty() }, DIFFICULTIES[d].name)));
  const kind = kindOfGame();

  const run = async (find: () => Promise<string>) => {
    problem.textContent = '';
    if (!form.reportValidity()) return;
    form.inert = true;
    try { await enter(find, player.take()); } catch (e) { problem.textContent = (e as Error).message; }
    form.inert = false;
  };
  const join = () => run(async () => {
    const found = readCode(codeInput.value);
    if (!found) throw new Error('A code is a word and six digits, such as RUBY-482107.');
    return found;
  });
  const create = () => run(() => createRoom(kind.mode(), level.value as Difficulty, kind.attacks()));
  // Enter joins when there is a code, and creates a room otherwise.
  const form = h('form', { onsubmit: (e: Event) => { e.preventDefault(); void (codeInput.value.trim() ? join() : create()); } },
    player.root,
    h('section', {}, h('h3', {}, 'Join a game'), h('div', { class: 'row' }, codeInput, choose('Join', code !== null, () => void join()))),
    h('section', {}, h('h3', {}, 'Or create one'),
      kind.root,
      h('div', { class: 'row' }, level, choose('Create', code === null, () => void create()))),
    problem);
  return { root: form, say: (text: string) => { problem.textContent = text; }, focus: () => (player.input.value ? codeInput : player.input).focus() };
}
