import { describe, expect, it } from 'vitest';
import { parse } from './transform';

describe('SVG transform parsing', () => {
  it('maps matrix coefficients into row-major order', () => {
    expect(parse('matrix(1,2,3,4,5,6)')).toEqual([1, 3, 5, 2, 4, 6]);
  });

  it('accepts whitespace between matrix coefficients', () => {
    expect(parse('matrix(1 2 3 4 5 6)')).toEqual([1, 3, 5, 2, 4, 6]);
  });

  it('rejects a matrix with too few coefficients', () => {
    expect(() => parse('matrix(1,2,3,4,5)')).toThrow();
  });

  it('parses a transform with surrounding whitespace', () => {
    expect(parse('  translate(4, 5)  ')).toEqual([1, 0, 4, 0, 1, 5]);
  });

  it('rejects an unknown transform', () => {
    expect(() => parse('unknown(1)')).toThrow();
  });
});
