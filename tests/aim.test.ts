import { describe, expect, it } from 'vitest';
import * as preview from '../src/preview';
import type { Slate } from '../src/sim/state';

const NONE = { laying: null, swapping: null }, venom = { kind: 'venom', power: 4 } as unknown as preview.Laying, chill = { kind: 'chill', power: 4 } as unknown as preview.Laying;
const moving = (id: number) => ({ ...venom, moving: { id } as Slate });

describe('choosing what the next click does', () => {
  it('swaps, and choosing it again cancels', () => {
    const swap = preview.aimSwap(NONE, 7);
    expect(swap).toEqual({ laying: null, swapping: 7 });
    expect(preview.aimSwap(swap, 7)).toEqual(NONE);
    expect(preview.aimSwap(swap, 8).swapping).toBe(8);
  });
  it('lays a slate, and choosing the same one again cancels', () => {
    const lay = preview.aimLay(NONE, venom);
    expect(lay).toEqual({ laying: venom, swapping: null });
    expect(preview.aimLay(lay, { ...venom })).toEqual(NONE);
    expect(preview.aimLay(lay, chill).laying).toEqual(chill);
    expect(preview.aimLay(lay, moving(3)).laying).toEqual(moving(3));
    expect(preview.aimLay(preview.aimLay(NONE, moving(3)), moving(3))).toEqual(NONE);
  });
  it('is one thing at a time', () => {
    expect(preview.aimLay({ laying: null, swapping: 7 }, venom).swapping).toBeNull();
    expect(preview.aimSwap({ laying: venom, swapping: null }, 7).laying).toBeNull();
  });
});
