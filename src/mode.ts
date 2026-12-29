import type { GameState } from './sim/state';

/** What a game alone is played on: the one board of old, or a new one each time, with relics. */
export type Mode = 'classic' | 'expedition';
export const MODES: readonly Mode[] = ['classic', 'expedition'];

export const modeOf = ({ expedition }: Pick<GameState, 'expedition'>): Mode => (expedition ? 'expedition' : 'classic');
