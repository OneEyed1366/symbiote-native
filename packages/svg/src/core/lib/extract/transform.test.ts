import { describe, expect, it } from 'vitest';
import { parse } from './transform';

describe('SVG transform parsing', () => {
  it.each([
    ['matrix(1,2,3,4,5,6)', [1, 3, 5, 2, 4, 6]],
    ['matrix(1 2 3 4 5 6)', [1, 3, 5, 2, 4, 6]],
    ['translate(4)', [1, 0, 4, 0, 1, 0]],
    ['  translate(4, 5)  ', [1, 0, 4, 0, 1, 5]],
    ['translateX(-.5)', [1, 0, -0.5, 0, 1, 0]],
    ['translateY(2.5E+3)', [1, 0, 0, 0, 1, 2_500]],
    ['scale(2)', [2, 0, 0, 0, 2, 0]],
    ['scale(2 0)', [2, 0, 0, 0, 0, 0]],
    ['scaleX(3)', [3, 0, 0, 0, 1, 0]],
    ['scaleY(4)', [1, 0, 0, 0, 4, 0]],
    ['translate(1e-4) scale(2)', [2, 0, 0.0001, 0, 2, 0]],
    [' ', null],
  ])('parses %s', (input, expected) => {
    expect(parse(input)).toEqual(expected);
  });

  it('rotates around the origin or an explicit center', () => {
    const origin = parse('rotate(90)');
    const center = parse('rotate(90, 2, 3)');
    expect(origin?.[0]).toBeCloseTo(0);
    expect(origin?.[1]).toBeCloseTo(-1);
    expect(origin?.[3]).toBeCloseTo(1);
    expect(center?.[2]).toBeCloseTo(5);
    expect(center?.[5]).toBeCloseTo(1);
  });

  it('parses both skew axes', () => {
    expect(parse('skewX(45)')?.[1]).toBeCloseTo(1);
    expect(parse('skewY(45)')?.[3]).toBeCloseTo(1);
  });

  it.each([
    'unknown(1)', 'matrix(1,2,3,4,5)', 'rotate(1,2)', 'scale()',
    'translate(1, )', 'translate(1,,2)', 'translate(1e-)', 'translate(1',
    'translate(1),', 'translate(1) garbage',
  ])('rejects malformed input %s with a syntax error', input => {
    expect(() => parse(input)).toThrow(SyntaxError);
  });
});
