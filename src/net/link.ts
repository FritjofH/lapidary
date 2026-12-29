import type { Difficulty } from '../data/difficulty';
import { keysFor, storeSeat } from './me';
import { PROTOCOL, type FromRelay, type Mode, type PingKind, type RoomInfo, type Spot, type Stamped, type ToRelay } from './messages';

const local = () => ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
/** Where the relay is. Empty means that this copy of the game has none, and can only be played alone. */
export const relayAddress = (): string => import.meta.env.VITE_RELAY || (local() ? 'http://127.0.0.1:5220' : '');

const UNREACHABLE = 'The game server cannot be reached. Try again in a moment.';

export async function createRoom(mode: Mode, difficulty: Difficulty, attacks: boolean): Promise<string> {
  const answer = await fetch(`${relayAddress()}/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, difficulty, attacks }) }).catch(() => null);
  if (answer?.status === 429) throw new Error('That was a lot of rooms. Wait a minute, and try again.');
  if (!answer?.ok) throw new Error(UNREACHABLE);
  return ((await answer.json()) as { code: string }).code;
}

export interface Listener {
  room?(room: RoomInfo, you: number): void;
  moves?(list: Stamped[], tick: number): void;
  tick?(tick: number): void;
  again?(): void;
  /** Another player points at a place on the board, or no longer does. */
  point?(seat: number, at: Spot | null): void;
  /** Another player says something about a place. */
  ping?(seat: number, at: Spot, kind: PingKind): void;
  /** The connection went away, or is back. */
  online?(on: boolean): void;
  /** The relay ended it for good, such as when the first player removed this one. */
  gone?(why: string): void;
}

/** Longest wait in ms between two tries to get back in. */
const LONGEST_WAIT = 8000;

/** The connection to a room. Once in, it finds its own way back after every interruption. */
export class Link {
  listener: Listener = {};
  /** What this copy of the game has already, so that the relay sends only the rest. */
  progress = () => ({ moves: 0, tick: 0 });
  room: RoomInfo | null = null;
  you = -1;
  online = false;
  private socket: WebSocket | null = null;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private over = false;

  private constructor(readonly code: string, private readonly name: string, readonly key: string) {}

  /** Joins a room. Fails with a reason that can be shown. */
  static async join(code: string, name: string): Promise<Link> {
    const refused: unknown[] = [];
    for (const { key, spare } of keysFor(code)) {
      const link = new Link(code, name, key);
      try { await link.enter(spare); storeSeat(code, key); return link; } catch (e) { refused.push(e); link.close(); }
    }
    throw refused[0];
  }

  private enter(spare: boolean) {
    return new Promise<void>((done, fail) => {
      this.open(spare, (why) => (why === null ? done() : fail(new Error(why))));
    });
  }

  /** `first` hears whether it worked. Later on, failures lead to new tries instead. */
  private open(spare = false, first?: (why: string | null) => void) {
    const socket = new WebSocket(`${relayAddress().replace(/^http/, 'ws')}/rooms/${this.code}`);
    let refused = UNREACHABLE;
    this.socket = socket;
    socket.onopen = () => {
      refused = 'There is no game with that code.';
      this.send({ t: 'hello', v: PROTOCOL, name: this.name, key: this.key, spare, ...this.progress() });
    };
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data as string) as FromRelay;
      if (m.t === 'no') refused = m.why;
      else this.hear(m);
      if (m.t !== 'room') return;
      refused = 'This game was opened in another tab.';
      first?.(null);
    };
    socket.onclose = ({ code }) => {
      if (first && this.room === null) first(refused);
      else this.lost(code, refused);
    };
  }

  private lost(code: number, why: string) {
    this.setOnline(false);
    // 1000 is the relay's own choice, such as when this seat was opened in another tab.
    if (code === 1000) this.listener.gone?.(why);
    else if (!this.over) this.retry();
  }

  private retry() {
    this.timer = setTimeout(() => this.open(), Math.min(LONGEST_WAIT, 500 * 2 ** this.tries++));
  }

  private setOnline(on: boolean) {
    if (on) this.tries = 0;
    if (on === this.online) return;
    this.online = on;
    this.listener.online?.(on);
  }

  private readonly ears: { [K in Exclude<FromRelay['t'], 'no'>]: (m: Extract<FromRelay, { t: K }>) => void } = {
    room: ({ room, you }) => { [this.room, this.you] = [room, you]; this.setOnline(true); this.listener.room?.(room, you); },
    moves: ({ list, tick }) => this.listener.moves?.(list, tick),
    tick: ({ tick }) => this.listener.tick?.(tick),
    again: () => this.listener.again?.(),
    point: ({ seat, at }) => this.listener.point?.(seat, at),
    ping: ({ seat, at, kind }) => this.listener.ping?.(seat, at, kind),
  };
  private hear(m: Exclude<FromRelay, { t: 'no' }>) { (this.ears[m.t] as (m: FromRelay) => void)(m); }

  /** False when there is no connection to send it over. */
  send(message: ToRelay): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /** Comes in anew, to hear everything that is missing. */
  again() { this.socket?.close(4000); }

  close() {
    this.over = true;
    clearTimeout(this.timer);
    this.listener = {};
    this.socket?.close(1000);
  }
}
