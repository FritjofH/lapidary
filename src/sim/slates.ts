import { SLATE_GAP, SLATE_KINDS, SLATES, type SlateKind } from '../data/slates';
import { TOWERS, type GemType } from '../data/towers';
import { hypot } from './exact';
import { cellIndex, inside, isReserved } from './grid';
import { boardOf } from './makeBoard';
import { slatePrice } from './relics';
import { isBuilding, type Outcome } from './round';
import type { GameState, Slate } from './state';

const gemOf = (kind: string) => TOWERS[kind].gem!;

/** The best scrap of a gem type. */
const bestScrap = (s: GameState, type: GemType) =>
  s.scraps.filter((k) => gemOf(k).type === type).sort((a, b) => gemOf(b).quality - gemOf(a).quality)[0] as string | undefined;

export interface SlateOffer { kind: SlateKind; power: number; parts: string[] }

/** Slates that this round's scraps can make. */
export function slateOffers(s: GameState): SlateOffer[] {
  if (s.phase !== 'ready') return [];
  return SLATE_KINDS.flatMap((kind) => {
    const parts = SLATES[kind].gems.map((g) => bestScrap(s, g)).filter((k) => k !== undefined);
    return parts.length < SLATES[kind].gems.length ? [] : [{ kind, parts, power: parts.reduce((sum, k) => sum + gemOf(k).quality, 0) }];
  });
}

/** Why a slate cannot lie on a cell, or null. `moving` is the slate that would leave its old place. */
export function slateSpot(s: GameState, x: number, y: number, moving?: Slate): Outcome {
  if (!inside(x, y)) return 'That is off the map.';
  if (isReserved(x, y, boardOf(s))) return 'Keep the entrance, checkpoints and vault clear.';
  if (s.cells[cellIndex(x, y)] !== 0) return 'A slate has to lie where creatures can walk.';
  const crowded = s.slates.some((o) => o !== moving && hypot(o.x - x, o.y - y) < SLATE_GAP);
  return crowded ? `Slates must lie at least ${SLATE_GAP} cells apart.` : null;
}

export function laySlate(s: GameState, kind: SlateKind, x: number, y: number): Outcome {
  const offer = slateOffers(s).find((o) => o.kind === kind), cost = slatePrice(s);
  if (!offer) return 'This round left no gems for that slate.';
  if (s.gold < cost) return `That costs ${cost} gold.`;
  const refused = slateSpot(s, x, y);
  if (refused) return refused;
  s.gold -= cost;
  for (const part of offer.parts) s.scraps.splice(s.scraps.indexOf(part), 1);
  s.slates.push({ id: s.nextId++, x, y, kind, power: offer.power, fresh: false, mvp: 0, kills: 0, waveDamage: 0, totalDamage: 0, cooldown: 0 });
  return null;
}

export function moveSlate(s: GameState, id: number, x: number, y: number): Outcome {
  if (!isBuilding(s)) return 'You can move slates between waves.';
  const slate = s.slates.find((o) => o.id === id);
  if (!slate) return 'Select a slate first.';
  const refused = slateSpot(s, x, y, slate);
  if (!refused) Object.assign(slate, { x, y });
  return refused;
}
