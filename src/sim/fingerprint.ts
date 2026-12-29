import { allSeats, as } from './seats';
import type { GameState } from './state';

/** A short number for a whole game (FNV-1a). Two copies of one game have the same, whoever sits in front of them. */
export function fingerprint(state: GameState): string {
  const text = as(state, 0, () => JSON.stringify(state.seats ? { ...state, seats: allSeats(state) } : state));
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
