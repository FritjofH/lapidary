import { describe, expect, it } from 'vitest';
import { FrameWatch } from '../src/frameWatch';
import { actionFor, KEYS, PAN_CODES } from '../src/keys';

describe('keys', () => {
  it('gives every key one meaning', () => {
    const codes = [...KEYS.flatMap((k) => k.codes), ...Object.keys(PAN_CODES)];
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('finds plus and minus by character, wherever the layout puts them', () => {
    expect(actionFor('Minus', '+')).toBe('zoomIn');
    expect(actionFor('Slash', '-')).toBe('zoomOut');
    expect(actionFor('Minus', '?')).toBeNull();
  });
});

describe('frame watch', () => {
  const run = (ms: number, frames: number, gapEvery = 0) => {
    let slow = 0;
    const watch = new FrameWatch(() => slow++, () => {});
    for (let i = 1; i <= frames; i++) watch.add(gapEvery && i % gapEvery === 0 ? 1000 : ms);
    return slow;
  };
  it('leaves a steady 60 fps alone', () => expect(run(16.7, 900)).toBe(0));
  it('reacts to a steady 40 fps', () => expect(run(25, 90)).toBe(1));
  it('ignores a tab that was away', () => expect(run(16.7, 900, 50)).toBe(0));
});
