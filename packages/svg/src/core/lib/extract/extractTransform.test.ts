import { describe, expect, it } from 'vitest';
import extractTransform, { props2transform, transformToMatrix } from './extractTransform';

describe('transform extraction', () => {
  it('preserves the column-major matrix API', () => {
    expect(extractTransform('translate(4 5) scale(2)')).toEqual([2, 0, 0, 2, 4, 5]);
    expect(extractTransform([1, 2, 3, 4, 5, 6])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(extractTransform(' ')).toEqual([1, 0, 0, 1, 0, 0]);
  });
  it('composes transform props with native-style arrays', () => {
    const props = props2transform({ translateX: 4, translateY: 5 });
    expect(transformToMatrix(props, [{ scale: 2 }])).toEqual([2, 0, 0, 2, 4, 5]);
  });
});
