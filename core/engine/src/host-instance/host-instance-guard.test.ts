// A framework types a function ref loosely, so a component narrows it with this guard, not a cast
import { describe, expect, it } from 'vitest';
import { createElement, hostInstance } from '@symbiote-native/engine';

describe('hostInstance', () => {
  it('returns the engine node a host ref carries', () => {
    const node = createElement('RCTView');

    expect(hostInstance(node)).toBe(node);
  });

  it.each([null, undefined, {}, 42, 'view'])(
    'returns undefined for %j, no host node',
    ref => {
      expect(hostInstance(ref)).toBeUndefined();
    },
  );
});
