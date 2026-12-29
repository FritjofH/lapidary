/** What a click would do, shown by the shape of the pointer. */
export type CursorKind = 'plain' | 'use' | 'place' | 'blocked' | 'stone' | 'slate' | 'swap' | 'pan' | 'turn';

const EDGE = 'stroke="#1a1008" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
const arrow = (light: string, dark: string) =>
  `<linearGradient id="a" x2="1" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient><path d="M2 2v20l5.5-4.6L11 25l4.4-2-3.4-7.2 7-.8z" fill="url(#a)" ${EDGE}/><path d="M4 6v11.5" stroke="#fff9" stroke-width="1.2" stroke-linecap="round"/>`;
const STEEL = arrow('#fff6df', '#b99a68'), BRASS = arrow('#fff0b0', '#e0951f'), RUST = arrow('#ffd9cc', '#c0452f');

/** Turns the drawing of one arrowhead to four sides, or to two. */
const around = (part: string, angles: number[]) => angles.map((a) => `<g transform="rotate(${a} 16 16)">${part}</g>`).join('');

/** Drawings on a 32 × 32 grid, with the point that clicks and the browser's own pointer in case the drawing fails. */
const CURSORS: Record<CursorKind, { art: string; at: [number, number]; spare: string }> = {
  plain: { art: STEEL, at: [2, 2], spare: 'default' },
  use: { art: BRASS, at: [2, 2], spare: 'pointer' },
  place: {
    art: `${BRASS}<path d="M19 17h7l3.5 4.5L22.5 30l-7-8.5z" fill="#6fe3f0" ${EDGE}/><path d="M16 21.5h13M20.5 21.5l2 7 2-7" fill="none" stroke="#fffc" stroke-width="1"/>`,
    at: [2, 2], spare: 'copy',
  },
  blocked: {
    art: `${RUST}<circle cx="23" cy="23" r="6.5" fill="#2a1410" stroke="#1a1008" stroke-width="4"/><circle cx="23" cy="23" r="6.5" fill="none" stroke="#ff6a4d" stroke-width="2.4"/><path d="M18.5 27.5l9-9" stroke="#ff6a4d" stroke-width="2.4"/>`,
    at: [2, 2], spare: 'not-allowed',
  },
  stone: {
    art: `<path d="M8 8l19 20" stroke="#1a1008" stroke-width="6" stroke-linecap="round"/><path d="M8 8l19 20" stroke="#a8703a" stroke-width="3" stroke-linecap="round"/><path d="M2 17C3 8 9 3 18 2c-4 3-6 4.5-7.5 7S6 13 2 17z" fill="#d6dde2" ${EDGE}/>`,
    at: [3, 14], spare: 'pointer',
  },
  slate: {
    art: `${BRASS}<path d="M15 22l8-5 8 5-8 5z" fill="#9fb4c8" ${EDGE}/><path d="M15 22v3l8 5 8-5v-3l-8 5z" fill="#5f7386" ${EDGE}/>`,
    at: [2, 2], spare: 'copy',
  },
  swap: {
    art: `${BRASS}<path d="M17 20h9M17 27h9" stroke="#1a1008" stroke-width="5" stroke-linecap="round"/><path d="M24 15.5l6 4.5-6 4.5zM19 22.5l-6 4.5 6 4.5z" fill="#6fe3f0" ${EDGE}/><path d="M17 20h8M18 27h8" stroke="#6fe3f0" stroke-width="2.2" stroke-linecap="round"/>`,
    at: [2, 2], spare: 'alias',
  },
  pan: { art: `${around(`<path d="M16 2l5 6h-3v6h-4V8h-3z" fill="#f0be5a" ${EDGE}/>`, [0, 90, 180, 270])}<circle cx="16" cy="16" r="3" fill="#fff0b0" ${EDGE}/>`, at: [16, 16], spare: 'grabbing' },
  turn: {
    art: `${around('<path d="M6 19A10.5 10.5 0 0 1 22 7.5" fill="none" stroke="#1a1008" stroke-width="6"/><path d="M6 19A10.5 10.5 0 0 1 22 7.5" fill="none" stroke="#f0be5a" stroke-width="3"/>', [0, 180])}${around(`<path d="M20 2.5l8 7.5-9.5 3z" fill="#f0be5a" ${EDGE}/>`, [0, 180])}`,
    at: [16, 16], spare: 'move',
  },
};

export function cursorCss(kind: CursorKind): string {
  const { art, at, spare } = CURSORS[kind];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${art}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${at.join(' ')}, ${spare}`;
}

/** The style sheets use these two for everything outside the board. */
export function installCursors(): void {
  for (const kind of ['plain', 'use'] as const) document.documentElement.style.setProperty(`--cursor-${kind}`, cursorCss(kind));
}

/** Sets the pointer of the board. Cheap to call every frame. */
export function boardCursor(canvas: HTMLElement): (kind: CursorKind) => void {
  let shown: CursorKind | null = null;
  return (kind) => {
    if (kind === shown) return;
    shown = kind;
    canvas.style.cursor = cursorCss(kind);
  };
}
