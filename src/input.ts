import { pageIsOpen } from './ui/dom';

export interface Position { x: number; y: number }
interface InputHandlers {
  /** False on the title screen, where the board does not react. */
  active: () => boolean;
  tap: (at: Position) => void;
  /** Returns whether the key did something. */
  key: (code: string) => boolean;
  gesture: () => void;
}

const PAN: Record<string, readonly [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
/** A press that moves further than this is a camera drag. */
const TAP_SLOP = 7;

const hasModifier = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey;
const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement;

export class Input {
  /** Where the mouse is over the board; null for touch. */
  mouse: Position | null = null;
  private press: Position | null = null;
  private readonly held = new Set<string>();

  constructor(canvas: HTMLCanvasElement, private readonly on: InputHandlers) {
    addEventListener('pointerdown', on.gesture);
    addEventListener('keydown', on.gesture);
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { this.press = e.button === 0 && e.isPrimary ? position(e) : null; });
    canvas.addEventListener('pointermove', (e) => { this.mouse = e.pointerType === 'mouse' ? position(e) : null; });
    canvas.addEventListener('pointerleave', () => { this.mouse = null; });
    canvas.addEventListener('pointerup', (e) => this.release(position(e)));
  }

  /** Calls `pan` for every direction key that is held. */
  forEachPan(pan: (right: number, down: number) => void) {
    for (const code of this.held) pan(...PAN[code]);
  }

  private release(at: Position) {
    const from = this.press;
    this.press = null;
    if (from && this.on.active() && Math.hypot(at.x - from.x, at.y - from.y) < TAP_SLOP) this.on.tap(at);
  }

  private keyDown(e: KeyboardEvent) {
    const ours = this.on.active() && !pageIsOpen();
    if (!ours || hasModifier(e) || isTyping(e)) return;
    if (e.code in PAN) this.held.add(e.code);
    else if (e.repeat || !this.on.key(e.code)) return;
    e.preventDefault();
  }
}

const position = (e: PointerEvent): Position => ({ x: e.clientX, y: e.clientY });
