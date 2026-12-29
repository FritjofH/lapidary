import { ShaderChunk } from 'three';
import { expect, it } from 'vitest';
import '../src/render/shadowEdge';

it('still finds the costly lookups in three.js, and leaves two cheap ones', () => {
  const [, directional] = ShaderChunk.shadowmap_pars_fragment.split('float getShadow( sampler2DShadow');
  const body = directional.slice(0, directional.indexOf('return mix'));
  expect(body.match(/texture\( shadowMap/g)).toHaveLength(2);
  expect(body).not.toContain('phi');
});
