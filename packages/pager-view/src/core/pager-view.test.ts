import { describe, expect, it } from 'vitest';
import { deduceLayoutDirection } from './utils';

describe('Pager layout direction', () => {
  it('resolves locale direction from the current layout', () => {
    expect(deduceLayoutDirection('locale', true)).toBe('rtl');
    expect(deduceLayoutDirection('locale', false)).toBe('ltr');
    expect(deduceLayoutDirection('ltr', true)).toBe('ltr');
  });
});
