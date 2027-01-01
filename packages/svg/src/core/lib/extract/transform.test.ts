import { describe, expect, it } from 'vitest';
import { parse } from './transform';

describe('SVG transform parsing', () => {
  it('maps matrix coefficients into row-major order', () => {
    expect(parse('matrix(1,2,3,4,5,6)')).toEqual([1, 3, 5, 2, 4, 6]);
  });
});
