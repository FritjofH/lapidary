import { DIFFICULTIES } from '../data/difficulty';
import { today } from '../daily';
import type { List, Row } from '../net/scores';
import { fetchToplist } from '../net/toplist';
import { h, openPage } from './dom';
import { kills, num } from './format';
import './tabs.css';
import './toplistPage.css';

const TABS: { list: List; name: string }[] = [{ list: 'solo', name: 'Alone' }, { list: 'expedition', name: 'Expedition' }, { list: 'daily', name: 'Today’s daily' }, { list: 'vs', name: 'Race' }, { list: 'coop', name: 'Together' }];

function result({ won, castle, endless, wave }: Row): string {
  if (!won) return `Wave ${wave}`;
  return endless ? `Won, then wave ${endless}` : `Won, vault ${num(castle)}`;
}

const line = (r: Row) => h('li', {}, h('b', {}, r.names), h('span', {}, result(r)), h('small', {}, `${DIFFICULTIES[r.difficulty].name} · ${kills(r.kills)}`));

const empty = (text: string) => h('p', { class: 'dim' }, text);

export function openToplist(): () => void {
  const body = h('div', { class: 'list', 'aria-live': 'polite' });
  let shown: List | null = null;

  const show = async (list: List) => {
    shown = list;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(TABS[i].list === list)));
    body.replaceChildren(empty('Loading…'));
    const content = await fetchToplist(list, today()).then((rows) => (rows.length > 0 ? h('ol', {}, ...rows.map(line)) : empty('Nobody yet. Be the first!')), () => empty('The toplist cannot be reached right now.'));
    // Another tab may have been opened in the meantime.
    if (shown === list) body.replaceChildren(content);
  };
  const tabs = TABS.map(({ list, name }) => h('button', { onclick: () => void show(list) }, name));
  const close = openPage('Toplist', h('div', { class: 'toplist' }, h('div', { class: 'tabs' }, ...tabs), body), { width: '520px' });
  void show('solo');
  return close;
}
