export interface Settings {
  /** Volumes run from 0 to 1. */
  sound: number;
  music: number;
  muted: boolean;
  quality: 'low' | 'medium' | 'high';
  /** How often the picture is redrawn, which is what drains a battery. */
  rate: 'saving' | 'smooth' | 'full';
  showPath: boolean;
  screenShake: boolean;
  autoStart: boolean;
  damageNumbers: boolean;
  meter: boolean;
  /** The panel about the wave is folded out. */
  waveInfo: boolean;
  /** Where the others point, in a game together. */
  pointers: boolean;
}

const KEY = 'lapidary.settings';
// A phone has no room for the meter beside the board.
const roomy = () => !globalThis.matchMedia?.('(max-width: 720px)').matches;
const DEFAULTS: Settings = {
  sound: 0.6, music: 0.35, muted: false, quality: 'high', rate: 'smooth',
  showPath: true, screenShake: true, autoStart: false, damageNumbers: true, meter: roomy(), waveInfo: false, pointers: true,
};

const volume = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const QUALITIES = ['low', 'medium', 'high'] as const, RATES = ['saving', 'smooth', 'full'] as const;
const oneOf = <T extends string>(all: readonly T[], value: unknown, fallback: T) => all.find((known) => known === value) ?? fallback;

function validate(raw: unknown, fallback: Settings): Settings {
  const from = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<keyof Settings, unknown>;
  return {
    sound: volume(from.sound, fallback.sound),
    music: volume(from.music, fallback.music),
    muted: flag(from.muted, fallback.muted),
    quality: oneOf(QUALITIES, from.quality, fallback.quality),
    rate: oneOf(RATES, from.rate, fallback.rate),
    showPath: flag(from.showPath, fallback.showPath),
    screenShake: flag(from.screenShake, fallback.screenShake),
    autoStart: flag(from.autoStart, fallback.autoStart),
    damageNumbers: flag(from.damageNumbers, fallback.damageNumbers),
    meter: flag(from.meter, fallback.meter),
    waveInfo: flag(from.waveInfo, fallback.waveInfo),
    pointers: flag(from.pointers, fallback.pointers),
  };
}

function load(): Settings {
  try {
    return validate(JSON.parse(localStorage.getItem(KEY) ?? 'null'), DEFAULTS);
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();

const listeners = new Set<(s: Settings) => void>();

export function changeSettings(patch: Partial<Settings>) {
  Object.assign(settings, validate(patch, settings));
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage. The change still holds for this visit.
  }
  for (const listener of [...listeners]) listener(settings);
}

/** Calls the listener after each change, not at once. Returns a function that stops it. */
export function onSettings(listener: (s: Settings) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
