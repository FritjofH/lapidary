import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'lapidary.settings';
const DEFAULTS = {
  sound: 0.6, music: 0.35, muted: false, quality: 'high', rate: 'smooth',
  showPath: true, screenShake: true, autoStart: false, damageNumbers: true, meter: true, waveInfo: false, pointers: true,
};

let store: Map<string, string>;

/** The module loads once, so each test imports a fresh copy. */
function open(saved?: unknown) {
  if (saved !== undefined) store.set(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved));
  vi.resetModules();
  return import('../src/settings');
}

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('loading', () => {
  it('uses the defaults when nothing is saved', async () => {
    expect((await open()).settings).toEqual(DEFAULTS);
  });

  it('reads saved values', async () => {
    const saved = { sound: 0.1, music: 0, muted: true, quality: 'low', rate: 'saving', showPath: false, screenShake: false, autoStart: true, damageNumbers: false, meter: true, waveInfo: false, pointers: true };
    expect((await open(saved)).settings).toEqual(saved);
  });

  it.each(['{broken', 'null', '7', '"text"', '[]'])('uses the defaults for junk: %s', async (junk) => {
    expect((await open(junk)).settings).toEqual(DEFAULTS);
  });

  it('checks each field on its own', async () => {
    const { settings } = await open({ sound: 9, music: 'loud', muted: 1, quality: 'ultra', rate: 144, autoStart: true, extra: 1 });
    expect(settings).toEqual({ ...DEFAULTS, sound: 1, autoStart: true });
  });

  it('works when storage throws', async () => {
    const refuse = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    const { settings, changeSettings } = await open();
    expect(settings).toEqual(DEFAULTS);
    changeSettings({ muted: true });
    expect(settings.muted).toBe(true);
  });
});

describe('changing', () => {
  it('updates the live object and saves it', async () => {
    const { settings, changeSettings } = await open();
    changeSettings({ quality: 'medium', music: 0.8 });
    expect(settings).toEqual({ ...DEFAULTS, quality: 'medium', music: 0.8 });
    expect((await open()).settings).toEqual(settings);
  });

  it('keeps the current value when the new one is not valid', async () => {
    const { settings, changeSettings } = await open({ sound: 0.2 });
    changeSettings({ sound: NaN, music: -3, muted: undefined });
    expect(settings).toEqual({ ...DEFAULTS, sound: 0.2, music: 0 });
  });

  it('tells listeners until they stop', async () => {
    const { settings, changeSettings, onSettings } = await open();
    const listener = vi.fn();
    const stop = onSettings(listener);
    changeSettings({ muted: true });
    expect(listener).toHaveBeenCalledExactlyOnceWith(settings);
    stop();
    changeSettings({ muted: false });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
