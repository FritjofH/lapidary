import { PACK_IDS, PACKS, raidPrice, RAIDS, type PackId } from '../data/raids';
import { KIND_INFO } from '../data/waves';
import type { Player, Stamped } from '../net/messages';
import { standings } from '../net/race';
import { arrival, attacksOn, raidRefusal } from '../net/raid';
import type { GameState } from '../sim/state';
import { mark } from './creepInfo';
import { h } from './dom';

export const packName = (pack: PackId) => `${PACKS[pack].count} ${KIND_INFO[PACKS[pack].kind].name.toLowerCase()}`;
const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };

export interface Front { state: GameState; players: readonly Player[]; attacks: readonly Stamped[] }

/** Where a player sends creatures at another one, and sees which ones are on their way. */
export class RaidPanel {
  readonly root = h('section', { class: 'raids', 'aria-label': 'Attacks' });
  /** Closed at first on a phone, where it would hide the board. */
  private readonly fold = h('details', { open: innerWidth > 720 });
  private readonly targets: HTMLButtonElement[];
  private readonly packs: { pack: PackId; button: HTMLButtonElement; price: HTMLElement }[];
  private readonly note = h('p', {});
  private readonly coming = h('p', { class: 'bad', role: 'status' });
  private chosen: number | null = null;
  private front: Front | null = null;

  constructor(players: readonly Player[], private readonly you: number, private readonly send: (to: number, pack: PackId) => void) {
    this.targets = players.map((p) => h('button', { onclick: () => { this.chosen = p.seat; this.draw(); } }, p.name));
    this.packs = PACK_IDS.map((pack) => {
      const price = h('small', {}), button = h('button', { title: PACKS[pack].hint, onclick: () => this.attack(pack) }, mark(PACKS[pack].kind, 16), packName(pack), price);
      return { pack, button, price };
    });
    this.fold.append(h('summary', {}, 'Attack ', h('kbd', {}, 'Z')), h('div', { class: 'targets', role: 'group', 'aria-label': 'Who to attack' }, ...this.targets), h('div', { class: 'packs' }, ...this.packs.map((p) => p.button)), this.note);
    this.root.append(this.fold, this.coming);
  }

  update(front: Front) {
    this.front = front;
    this.draw();
  }

  /** Steps through the attacks that are possible. Returns why there are none. */
  focusNext(): string | null {
    this.fold.open = true;
    const able = this.packs.map((p) => p.button).filter((b) => !b.disabled);
    able[(able.indexOf(document.activeElement as HTMLButtonElement) + 1) % able.length]?.focus();
    return able.length > 0 ? null : this.note.textContent || 'You cannot attack now.';
  }

  /** The chosen player, or whoever leads among the others while that one cannot be attacked. */
  private get target(): Player | undefined {
    const { players } = this.front!, open = standings(players).filter((p) => p.seat !== this.you && !p.left && p.score?.state === 'playing');
    return open.find((p) => p.seat === this.chosen) ?? open[0];
  }

  private refusal(target: Player | undefined) {
    const { players, attacks } = this.front!;
    return target ? raidRefusal(players, attacks, this.you, target.seat) : 'Nobody to attack.';
  }

  private attack(pack: PackId) {
    const { target } = this;
    if (target && this.refusal(target) === null) this.send(target.seat, pack);
  }

  private draw() {
    const { state, players, attacks } = this.front!, { target } = this, refusal = this.refusal(target);
    const waiting = state.raids?.coming ?? [];
    write(this.coming, waiting.map((r) => `${players[r.from].name} sends you ${packName(r.pack)} with wave ${Math.max(r.wave, state.phase === 'wave' ? state.wave + 1 : state.wave)}.`).join(' '));
    players.forEach((p, i) => {
      this.targets[i].hidden = p.seat === this.you || p.left || p.score?.state !== 'playing';
      this.targets[i].setAttribute('aria-pressed', String(p === target));
    });
    for (const { pack, button, price } of this.packs) {
      const cost = raidPrice(pack, state.wave);
      write(price, `${cost} gold`);
      button.disabled = refusal !== null || state.gold < cost;
    }
    write(this.note, refusal ?? `With ${target!.name}’s wave ${arrival(target!)}. ${attacksOn(attacks, target!.seat, arrival(target!))} of ${RAIDS.most} sent.`);
  }
}
