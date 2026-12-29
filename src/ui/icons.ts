import { SLATES, type SlateKind } from '../data/slates';
import { TOWERS, type GemType } from '../data/towers';
import { GEM_COLORS } from '../render/palette';
import { portrait } from '../render/portraits';

/** Outline and facet lines per cut, on a 32 × 32 grid. They match the 3D shapes. */
const SHAPES: Record<GemType, [outline: string, facets: string]> = {
  B: ['M16 3l8 5 3 8-3 8-8 5-8-5-3-8 3-8z', 'M16 9l5 3 2 4-2 4-5 3-5-3-2-4 2-4zM16 3v6M27 16h-4M16 29v-6M5 16h4'],
  D: ['M9 5h14l7 8-14 16L2 13z', 'M2 13h28M9 5l3 8 4 16 4-16 3-8M12 13l4-8 4 8'],
  E: ['M16 5c8 0 13 5 13 11s-5 11-13 11S3 22 3 16 8 5 16 5z', 'M8 13c2-3 5-4 9-4M22 21c2-1 3-3 3-5'],
  G: ['M10 3h12l5 5v16l-5 5H10l-5-5V8z', 'M12 8h8l2 2v12l-2 2h-8l-2-2V10zM10 3l2 5M22 3l-2 5M10 29l2-5M22 29l-2-5'],
  P: ['M16 2l8 9v13l-8 6-8-6V11z', 'M16 2l-3 10v14l3 4M16 2l3 10v14l-3 4M8 11l5 1h6l5-1'],
  Q: ['M16 2c6 8 10 12 10 18a10 10 0 0 1-20 0C6 14 10 10 16 2z', 'M16 2l-4 16 4 12 4-12zM6 20l6-2h8l6 2'],
  R: ['M16 3l13 10-5 15H8L3 13z', 'M16 10l6 5-2 7h-8l-2-7zM16 3v7M29 13l-7 2M24 28l-4-6M8 28l4-6M3 13l7 2'],
  Y: ['M16 2l10 14-10 14L6 16z', 'M6 16h20M16 2l-4 14 4 14 4-14z'],
};

let nextId = 0;
function gemSvg(type: GemType, size: number, second?: GemType) {
  const [outline, facets] = SHAPES[type], color = GEM_COLORS[type];
  const id = `gem-${nextId++}`;
  const fill = second
    ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset=".35" stop-color="${color}"/><stop offset=".75" stop-color="${GEM_COLORS[second]}"/></linearGradient></defs>`
    : '';
  return `<svg class="gem" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">${fill}<path d="${outline}" fill="${second ? `url(#${id})` : color}" stroke="#0a100d" stroke-width="1"/><path d="${facets}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1"/></svg>`;
}

/** Markup for the icon of any gem, special tower or slate: a picture of the real one, or a drawing without a page. */
export function towerIcon(kind: string, size = 32): string {
  const picture = portrait(kind), [main, second] = Object.hasOwn(SLATES, kind) ? SLATES[kind as SlateKind].gems : TOWERS[kind].colors;
  return picture ? `<img class="gem" src="${picture}" width="${size}" height="${size}" alt="" draggable="false">` : gemSvg(main, size, second);
}
