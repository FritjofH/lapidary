import { relayAddress } from './link';
import type { Entry, List, Row } from './scores';

const KEY = 'lapidary.unsent', MOST = 5;

function unsent(): Entry[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function store(list: Entry[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MOST))); } catch { /* Blocked or full: this score is lost. */ }
}

/** The place, null when the entry was refused, or undefined when nobody answered. */
async function post(entry: Entry): Promise<number | null | undefined> {
  const answer = await fetch(`${relayAddress()}/scores`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) }).catch(() => null);
  const busy = !answer || answer.status === 429 || answer.status >= 500;
  if (busy) return undefined;
  return answer.ok ? ((await answer.json()) as { place: number }).place : null;
}

/** Sends in a finished game, and says how that went. Without a connection it waits on this device. */
export async function sendIn(entry: Entry): Promise<string> {
  if (relayAddress() === '') return '';
  const place = await post(entry);
  if (place === undefined) { store([...unsent(), entry]); return 'The toplist cannot be reached. Your game will be sent in later.'; }
  if (place === null) return 'The toplist did not accept this game.';
  return place === 0 ? 'Not enough for the toplist this time.' : `Number ${place} on the toplist`;
}

/** Tries again with what could not be sent before. */
export async function sendUnsent() {
  const list = unsent();
  if (list.length === 0 || relayAddress() === '') return;
  store([]);
  for (const entry of list) if ((await post(entry)) === undefined) store([...unsent(), entry]);
}

export async function fetchToplist(list: List, day: string): Promise<Row[]> {
  const answer = await fetch(`${relayAddress()}/scores/${list}${list === 'daily' ? `?day=${day}` : ''}`);
  if (!answer.ok) throw new Error('No toplist');
  return (await answer.json()) as Row[];
}
