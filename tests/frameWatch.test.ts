import { expect, it } from 'vitest';
import { FrameWatch } from '../src/frameWatch';

/** Plays frames whose length depends on how often the picture was made coarser. */
function play(length: (lowered: number) => number, frames = 2000) {
  let lowered = 0;
  const watch = new FrameWatch(() => lowered++, () => lowered--);
  for (let i = 0; i < frames; i++) watch.add(length(lowered));
  return lowered;
}

it('keeps the picture sharp when something else caps the frame rate', () => {
  expect(play(() => 33.3)).toBe(0);
});

it('makes the picture coarser until a slow graphics card keeps up', () => {
  expect(play((lowered) => 30 * 0.75 ** lowered)).toBe(2);
});
