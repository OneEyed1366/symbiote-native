import { describe, expect, it } from 'vitest';
import { parsePossibleSources } from './utils';

describe('Lottie sources', () => {
  it('passes remote animation URLs to the native view', () => {
    expect(parsePossibleSources({ uri: 'https://example.com/animation.json' })).toEqual({
      sourceURL: 'https://example.com/animation.json',
    });
  });
});
