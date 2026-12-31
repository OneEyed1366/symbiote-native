import { describe, expect, it } from 'vitest';
import { createIconSourceCache } from './create-icon-source-cache';

describe('icon image cache', () => {
  it('keeps images separate by key and cache instance', () => {
    const cache = createIconSourceCache();
    const image = { uri: 'file:///icon.png', width: 24, height: 24, scale: 1 };
    cache.setValue('home:24', image);
    expect(cache.get('home:24')).toEqual(image);
    expect(cache.get('home:48')).toBeUndefined();
    expect(createIconSourceCache().get('home:24')).toBeUndefined();
  });
});
