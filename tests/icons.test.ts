import { expect, it } from 'vitest';
import { towerIcon } from '../src/ui/icons';

it('gives every icon its own gradient, as one inside a hidden panel does not paint', () => {
  const id = (svg: string) => /linearGradient id="([^"]+)"/.exec(svg)![1];
  const a = towerIcon('silver'), b = towerIcon('silver');
  expect(id(a)).not.toBe(id(b));
  expect(a).toContain(`url(#${id(a)})`);
});
