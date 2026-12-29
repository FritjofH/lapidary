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

it('is not fooled into a coarser picture by a slow start under a frame cap', () => {
  let lowered = 0;
  const watch = new FrameWatch(() => lowered++, () => lowered--);
  for (let i = 0; i < 2000; i++) watch.add(i < 10 ? 150 : 33.3);
  expect(lowered).toBe(0);
});

it('is not fooled by a screen whose refreshes do not fit the limit', () => {
  // 60 pictures a second on a 100 Hz screen come after 20, 20 and 10 ms.
  let lowered = 0;
  const watch = new FrameWatch(() => lowered++, () => lowered--), gaps = [20, 20, 10];
  for (let i = 0; i < 150; i++) watch.add(gaps[i % 3]);
  expect(lowered).toBe(0);
});
