import { beforeEach, describe, expect, it, vi } from 'vitest';
import { beginGuide, endGuide, goodCells, guideIsOn, hintFor, isNewHere } from '../src/guide';
import { nextMove } from '../src/sim/bot';
import { Game } from '../src/sim/game';
import { pathLength } from '../src/sim/grid';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const placeAll = (g: Game) => { for (const c of goodCells(g.state)) expect(g.dispatch({ type: 'place', ...c })).toBeNull(); };
const id = (g: Game) => hintFor(g.state)?.id;

describe('the hints of a first game', () => {
  it('follow the first round', () => {
    const g = new Game(3);
    expect(id(g)).toBe('place');
    placeAll(g);
    expect(['keep', 'merge']).toContain(id(g));
    g.dispatch({ type: 'keep', id: g.state.towers[0].id });
    expect(id(g)).toBe('start');
    g.dispatch({ type: 'startWave' });
    expect(id(g)).toBe('walk');
  });
  it('point at a merge when there is one', () => {
    const g = new Game(3);
    placeAll(g);
    g.state.towers.forEach((t, i) => { t.kind = i < 2 ? 'B1' : `${'DGQ'[i - 2]}1`; });
    expect(id(g)).toBe('merge');
    g.state.towers[1].kind = 'R1';
    expect(id(g)).toBe('keep');
  });
  it('speak of better odds only when there is gold for them', () => {
    const g = new Game(3);
    g.state.wave = 2;
    expect(id(g)).toBe('maze');
    g.state.gold = 40;
    expect(id(g)).toBe('odds');
    g.dispatch({ type: 'upgradeOdds' });
    expect(id(g)).toBe('maze');
    Object.assign(g.state, { wave: 4, level: 1, gold: 40 });
    expect(id(g), 'the wave after which most can pay for it').toBe('odds');
    g.dispatch({ type: 'upgradeOdds' });
    expect(id(g)).toBe('done');
  });
  it('are there in every moment of three waves, and then stop', () => {
    const g = new Game(8), seen = new Set<string>();
    while (g.state.wave < 5) {
      const hint = hintFor(g.state);
      if (g.state.wave < 4) expect(hint, `${g.state.wave} ${g.state.phase}`).not.toBeNull();
      if (hint) seen.add(hint.id);
      const move = nextMove(g, 'planner');
      if (move) g.dispatch(move); else g.tick();
    }
    expect(hintFor(g.state)).toBeNull();
    for (const needed of ['place', 'start', 'walk', 'maze', 'foe', 'done']) expect([...seen]).toContain(needed);
  });
});

it('marks cells that can be built on and that make the walk longer', () => {
  const g = new Game(3), before = pathLength(g.route);
  for (let round = 0; round < 2; round++) {
    expect(goodCells(g.state)).toHaveLength(5);
    placeAll(g);
    g.dispatch({ type: 'keep', id: g.state.towers.find((t) => t.fresh)!.id });
    Object.assign(g.state, { phase: 'place' });
  }
  expect(pathLength(g.route)).toBeGreaterThan(before);
});

it('is for people who never played here, until it is over or skipped', () => {
  expect([isNewHere(), guideIsOn()]).toEqual([true, false]);
  beginGuide();
  expect(guideIsOn()).toBe(true);
  endGuide();
  expect([isNewHere(), guideIsOn()]).toEqual([false, false]);
  beginGuide();
  expect(guideIsOn()).toBe(true);
});
