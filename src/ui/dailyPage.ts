import { dailyGame, playedDays, today, tries } from '../daily';
import type { Played } from '../history';
import type { Game } from '../sim/game';
import { openPage, h } from './dom';
import { nameField } from './nameField';
import { day, kills, outcome, plural } from './format';
import './newGamePage.css';
import './endPage.css';

const DAYS_SHOWN = 7;

/** The first try counts most: after that you know which gems come. */
function dayRow(date: string) {
  const games = tries(date);
  return h('li', { class: games[0].won && 'won' }, h('b', {}, outcome(games[0])),
    h('small', {}, `${day(date)} · ${kills(games[0].kills)} · first of ${plural(games.length, 'try', 'tries')}`));
}

/** One line to send to a friend. */
export function dailyLine(date: string, game: Played, attempt: number): string {
  return `Lapidary daily game, ${day(date)}: ${outcome(game).replace(/^./, (c) => c.toLowerCase())}, ${kills(game.kills)}, try ${attempt}`;
}

export function openDaily(options: { hasSave: boolean; onStart: (game: Game) => void }): () => void {
  const date = today(), days = playedDays().slice(0, DAYS_SHOWN), done = tries(date).length;
  const player = nameField();
  const start = (e: Event) => { e.preventDefault(); player.take(); close(); options.onStart(dailyGame(date)); };
  const button = h('button', { class: 'primary', type: 'submit' }, done > 0 ? 'Try again' : 'Start');
  const close = openPage('Daily game', h('div', { class: 'new-game end' },
    h('p', {}, `Everyone who plays on ${day(date)} is offered the same gems in the same order, on Normal. Better odds and wishes still change what you get.`),
    done > 0 && h('p', { class: 'dim' }, 'You have played today. You can try again, but only the first try is a surprise.'),
    options.hasSave && h('p', { class: 'replaces' }, 'Your saved game will be replaced.'),
    h('form', { class: 'new-game', onsubmit: start }, player.root, button),
    days.length > 0 && h('section', {}, h('h3', {}, 'Your daily games'), h('ol', { class: 'records' }, ...days.map(dayRow)))), { width: '460px' });
  (player.input.value ? button : player.input).focus();
  return close;
}
