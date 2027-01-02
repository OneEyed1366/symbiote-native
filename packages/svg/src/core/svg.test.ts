import { describe, expect, it } from 'vitest';
import { parse } from './lib/extract/transform';
import extractOpacity from './lib/extract/extractOpacity';

describe('SVG core', () => {
  it('parses a transform and clamps opacity', () => {
    expect(parse('translate(2 3)')).toBeDefined();
    expect(extractOpacity(2)).toBe(1);
  });
});
