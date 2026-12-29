import { actionFor, PAN_CODES, repeats, type KeyAction } from './keys';
import { pageIsOpen } from './ui/dom';

export interface Position { x: number; y: number }
/** How the mouse is moving the camera. */
export type Drag = 'pan' | 'turn';
interface InputHandlers {
  /** False on the title screen, where the board does not react. */
  active: () => boolean;
  tap: (at: Position) => void;
  /** A finger that stays where it is. */
  hold: (at: Position) => void;
  action: (action: KeyAction) => void;
  /** Keys 1–6, counted from 0. The sixth gem comes with a relic. */
  slot: (index: number) => void;
  gesture: () => void;
}

/** A press that moves further than this is a camera drag. */
const TAP_SLOP = 7;
const HOLD_MS = 500;

/** Keys that belong to the browser, a text field, or a button that has focus. */
const NOT_OURS: ((e: KeyboardEvent) => boolean)[] = [
  (e) => e.ctrlKey, (e) => e.metaKey, (e) => e.altKey,
  (e) => e.target instanceof HTMLInputElement,
  (e) => e.key === 'Enter' && e.target instanceof HTMLButtonElement,
];

export class Input {
  /** Where the mouse is over the board; null for touch. */
  mouse: Position | null = null;
  drag: Drag | null = null;
  /** When the mouse or a key was last used. */
  usedAt = performance.now();
  private press: Position | null = null;
  private holding: ReturnType<typeof setTimeout> | undefined;
  private readonly held = new Set<string>();

  constructor(canvas: HTMLCanvasElement, private readonly on: InputHandlers) {
    for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(type, () => { this.usedAt = performance.now(); }, { passive: true, capture: true });
    addEventListener('pointerdown', on.gesture);
    addEventListener('keydown', on.gesture);
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.press = e.button === 0 && e.isPrimary ? position(e) : null;
      this.drag = e.button === 0 ? null : 'turn';
      this.waitForHold(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      this.mouse = e.pointerType === 'mouse' ? position(e) : null;
      if (this.press && apart(this.press, position(e)) >= TAP_SLOP) { this.drag = 'pan'; clearTimeout(this.holding); }
    });
    canvas.addEventListener('pointercancel', () => { clearTimeout(this.holding); this.press = this.drag = null; });
    canvas.addEventListener('pointerleave', () => { this.mouse = null; });
    canvas.addEventListener('pointerup', (e) => this.release(position(e)));
  }

  /** Calls `pan` for every direction key that is held. */
  forEachPan(pan: (right: number, down: number) => void) {
    for (const code of this.held) pan(...PAN_CODES[code]);
  }

  /** A second finger means that the camera is being moved. */
  private waitForHold(e: PointerEvent) {
    clearTimeout(this.holding);
    if (!this.press || e.pointerType === 'mouse') return;
    this.holding = setTimeout(() => {
      const at = this.press;
      this.press = null;
      if (at && this.on.active()) this.on.hold(at);
    }, HOLD_MS);
  }

  private release(at: Position) {
    clearTimeout(this.holding);
    const from = this.press;
    this.press = this.drag = null;
    if (!from || !this.on.active()) return;
    if (apart(from, at) < TAP_SLOP) this.on.tap(at);
  }

  private keyDown(e: KeyboardEvent) {
    if (pageIsOpen() || !this.on.active()) return;
    if (NOT_OURS.some((rule) => rule(e))) return;
    if (this.handle(e)) e.preventDefault();
  }

  /** Returns whether the key means something here. */
  private handle(e: KeyboardEvent): boolean {
    if (e.code in PAN_CODES) { this.held.add(e.code); return true; }
    const slot = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
    if (slot) { this.on.slot(+slot[1] - 1); return true; }
    const action = actionFor(e.code, e.key);
    if (!action) return false;
    if (!e.repeat || repeats(action)) this.on.action(action);
    return true;
  }
}

const apart = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y);
const position = (e: PointerEvent): Position => ({ x: e.clientX, y: e.clientY });
