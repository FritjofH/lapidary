import { DurableObject } from 'cloudflare:workers';
import { Game } from '../../src/sim/game';
import { judge, judgeAlone, judgeDaily, judgeExpedition, readEntry, weigh, type Entry, type List, type Row, type Verdict } from '../../src/net/scores';
import { readCode } from '../../src/net/messages';
import { guarded, isFaultCode } from './faults';

const KEPT = 100, DAYS_KEPT = 7, DAY = 24 * 60 * 60 * 1000;
interface Judged { names: string; verdict: Verdict | null }

/** Today, yesterday and tomorrow: somewhere on earth it is that day. */
const isAbout = (day: string, now = Date.now()) => Math.abs(Date.parse(day) - now) < 2 * DAY;

/** The toplists. It believes no score: it plays every game again, and writes down what comes out. */
export class Board extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    guarded('open-board', () => ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS scores (
      list TEXT NOT NULL, day TEXT NOT NULL, game TEXT NOT NULL, names TEXT NOT NULL, row TEXT NOT NULL,
      a INTEGER, b INTEGER, c INTEGER, d INTEGER, e INTEGER, f INTEGER, PRIMARY KEY (list, day, game))`));
  }

  /** The place on the list from 1, 0 when it did not make the list, or null when the entry is no good. */
  async submit(text: string): Promise<number | null> { return guarded('submit', () => this.enter(text)); }

  /** Writes down an error of the relay outside this object. */
  async report(code: string) { if (isFaultCode(code)) console.error(code); }

  private async enter(text: string): Promise<number | null> {
    const entry = readEntry(text), judged = entry && (await this.judge(entry));
    if (!judged?.verdict) return null;
    const list = entry!.kind, day = entry!.kind === 'daily' ? entry!.day : '';
    this.write(list, day, { ...judged, verdict: judged.verdict });
    return this.read(list, day).findIndex((r) => r.game === judged.verdict!.game) + 1;
  }

  private judge(e: Entry): Judged | Promise<Judged | null> | null {
    if (e.kind === 'solo') return { names: e.name, verdict: judgeAlone(e.seed, e.difficulty, e.tape) };
    if (e.kind === 'expedition') return { names: e.name, verdict: judgeExpedition(e.seed, e.difficulty, e.board, e.tape) };
    if (e.kind === 'daily') return isAbout(e.day) ? { names: e.name, verdict: judgeDaily(e.day, e.tape) } : null;
    return this.judgeRoom(e);
  }

  /** The room itself knows who played, with which gems, and in a game together also every move. */
  private async judgeRoom(e: Extract<Entry, { code: string }>): Promise<Judged | null> {
    const code = readCode(e.code), ticket = code && (await this.env.ROOMS.get(this.env.ROOMS.idFromName(code)).ticket(e.key));
    if (!ticket || ticket.mode !== e.kind) return null;
    const { seed, difficulty, players, name, tick, moves } = ticket;
    if (e.kind === 'vs') return { names: name, verdict: judgeAlone(seed, difficulty, e.tape) };
    return { names: players.join(', '), verdict: judge(() => Game.together(seed, difficulty, players.length), moves, tick) };
  }

  private write(list: List, day: string, { names, verdict: { row, game } }: { names: string; verdict: Verdict }) {
    const { sql } = this.ctx.storage;
    // The same game again can only have come further: by the rest of a team, or in endless mode. Whoever sent it first keeps it.
    sql.exec(`INSERT INTO scores VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET row = excluded.row, a = excluded.a, b = excluded.b, c = excluded.c, d = excluded.d, e = excluded.e, f = excluded.f
      WHERE (excluded.a, excluded.b, excluded.c, excluded.d, excluded.e, excluded.f) > (scores.a, scores.b, scores.c, scores.d, scores.e, scores.f)`,
      list, day, game, names, JSON.stringify(row), ...weigh(row));
    sql.exec('DELETE FROM scores WHERE list = ? AND day = ? AND game NOT IN (SELECT game FROM scores WHERE list = ? AND day = ? ORDER BY a DESC, b DESC, c DESC, d DESC, e DESC, f DESC, rowid LIMIT ?)', list, day, list, day, KEPT);
    sql.exec("DELETE FROM scores WHERE day <> '' AND day < ?", new Date(Date.now() - DAYS_KEPT * DAY).toISOString().slice(0, 10));
  }

  async top(list: List, day: string): Promise<(Row & { game: string })[]> { return guarded('toplist', () => this.read(list, day)); }

  private read(list: List, day: string): (Row & { game: string })[] {
    return this.ctx.storage.sql.exec<{ game: string; names: string; row: string }>(
      'SELECT game, names, row FROM scores WHERE list = ? AND day = ? ORDER BY a DESC, b DESC, c DESC, d DESC, e DESC, f DESC, rowid LIMIT ?', list, day, KEPT)
      .toArray().map(({ game, names, row }) => ({ game, names, ...(JSON.parse(row) as Omit<Row, 'names'>) }));
  }
}
