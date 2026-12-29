import { GEMS_PER_ROUND, type Point } from './data/balance';
import { history } from './history';
import { nextMazeCell } from './sim/bot';
import { boardOf } from './sim/makeBoard';
import { isBuilding, levelCost, mergeResult } from './sim/round';
import type { GameState } from './sim/state';

const KEY = 'lapidary.guide';
/** For browsers that refuse storage: then it is known until the page closes. */
let kept: string | null = null;
const read = () => { try { return localStorage.getItem(KEY); } catch { return kept; } };
const write = (value: 'on' | 'done') => { try { localStorage.setItem(KEY, value); } catch { kept = value; } };

/** Nobody has finished a game in this browser, or been through the hints. */
export const isNewHere = () => read() === null && history().length === 0;
export const guideIsOn = () => read() === 'on';
export const beginGuide = () => write('on');
export const endGuide = () => write('done');

export interface Hint { id: string; title: string; text: string }

const COUNT = GEMS_PER_ROUND[0];
/** Waves with hints. */
export const GUIDED = 3;
const HINTS = {
  place: { title: `Place ${COUNT} gems`, text: 'Click the green marks, or any free cell. You see what a gem is once it is down.' },
  keep: { title: 'Keep one gem', text: `Pick a card at the bottom and press Keep. The other ${COUNT - 1} turn to stone. Stones do not attack, but creatures have to walk round them.` },
  merge: { title: 'Two of the same', text: 'You have gems that are exactly alike. Merge them into one that is a quality better, and you keep that one. The rest turn to stone, which creatures have to walk round.' },
  start: { title: 'Ready to fight', text: 'Press Start wave. Creatures visit the numbered checkpoints in order and then go for your vault, at the bottom right.' },
  walk: { title: 'Your gem shoots by itself', text: 'Every kill pays gold. A creature that reaches the vault takes health from it.' },
  maze: { title: 'Make them walk', text: 'The longer the walk, the longer your gems can shoot. Build round a checkpoint, as the green marks do, and watch Path at the top grow.' },
  odds: { title: 'Better gems', text: 'You have the gold for better odds. The button is at the top: it makes good gems more likely in every round from now on.' },
  recipes: { title: 'Think of recipes', text: 'Certain gems make a special tower together. A card tells you when a gem helps with one, and Recipes at the top shows them all.' },
  foe: { title: 'Know your enemy', text: 'Click a creature to see its health and what hurts it most. The name of the wave, at the top left, shows what comes next.' },
  done: { title: 'You know the game now', text: 'Keep building the maze, and look for recipes. How to play, on the first page, explains the rest: slates, wishes, swaps and more.' },
} satisfies Record<string, Omit<Hint, 'id'>>;

const canMerge = (s: GameState) => s.towers.some((t) => t.fresh && mergeResult(s, t, 2) !== null);
const canImprove = (s: GameState) => s.level === 1 && s.gold >= (levelCost(s) ?? Infinity) && !s.towers.some((t) => t.fresh);

const BY_PHASE: Partial<Record<GameState['phase'], (s: GameState) => keyof typeof HINTS>> = {
  place: (s) => (canImprove(s) ? 'odds' : s.wave === 1 ? 'place' : 'maze'),
  choose: (s) => (canMerge(s) ? 'merge' : s.wave === 1 ? 'keep' : 'recipes'),
  ready: () => 'start',
  wave: (s) => (s.wave === 1 ? 'walk' : 'foe'),
};

/** What helps a new player at this moment. Null once they are on their own. */
export function hintFor(s: GameState): Hint | null {
  const last = s.wave === GUIDED + 1 && isBuilding(s) ? (canImprove(s) ? 'odds' : 'done') : undefined;
  const id = s.wave <= GUIDED ? BY_PHASE[s.phase]?.(s) : last;
  return id ? { id, ...HINTS[id] } : null;
}

/** Where the gems that are left in this round do most good. */
export function goodCells(s: GameState): Point[] {
  const cells: Point[] = [], left = s.phase === 'place' ? COUNT - s.towers.filter((t) => t.fresh).length : 0;
  while (cells.length < left) cells.push(nextMazeCell(s.cells, cells, boardOf(s)));
  return cells;
}
