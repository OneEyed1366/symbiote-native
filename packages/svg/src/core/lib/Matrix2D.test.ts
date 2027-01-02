import { beforeEach, describe, expect, it } from 'vitest';
import { append, appendTransform, reset, toArray } from './Matrix2D';

describe('affine matrices', () => {
  beforeEach(reset);
  it('composes and resets positional matrices', () => {
    append(1, 0, 0, 1, 4, 5);
    append(2, 0, 0, 3, 0, 0);
    expect(toArray()).toEqual([2, 0, 0, 3, 4, 5]);
    reset();
    expect(toArray()).toEqual([1, 0, 0, 1, 0, 0]);
  });
  it('applies a transform around its registration point', () => {
    appendTransform(5, 6, 2, 3, 0, 0, 0, 1, 2);
    expect(toArray()).toEqual([2, 0, -0, 3, 3, 0]);
  });
});
