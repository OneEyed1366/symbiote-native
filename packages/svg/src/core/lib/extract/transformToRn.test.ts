import { describe, expect, it } from 'vitest';
import { parse } from './transformToRn';

describe('native transform parsing', () => {
  it('converts chained transforms into native operations', () => {
    expect(parse('translate(2, 3) scale(4 5) rotate(90) skewX(10)')).toEqual([
      { translateX: 2 }, { translateY: 3 }, { scaleX: 4 }, { scaleY: 5 },
      { rotate: '90deg' }, { skewX: '10deg' },
    ]);
  });
  it('preserves the native nine-coefficient matrix', () => {
    expect(parse('matrix(1 2 3 4 5 6 7 8 9)')).toEqual([
      { matrix: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    ]);
  });
  it('rejects a six-coefficient matrix and an empty transform', () => {
    expect(() => parse('matrix(1 2 3 4 5 6)')).toThrow(SyntaxError);
    expect(() => parse('')).toThrow(SyntaxError);
  });
});
