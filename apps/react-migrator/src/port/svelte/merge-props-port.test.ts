import { describe, expect, it } from 'vitest';
import { mergeProps } from '../../../../../adapters/svelte/src/port-runtime/merge-props';

describe('lazy prop spreads', () => {
  it('retains only enumerable own fields and lets the last source win', () => {
    const symbol = Symbol('field');
    const right = Object.create({ inherited: 'hidden', toString: 'hidden' });
    Object.defineProperty(right, 'name', {
      value: 'hidden',
      enumerable: false,
    });
    right[symbol] = 'last';
    const merged = mergeProps(
      { toString: 'own', name: 'first', [symbol]: 'first' },
      right,
    );
    expect(merged.toString).toBe('own');
    expect(merged.name).toBe('first');
    expect(merged[symbol]).toBe('last');
    expect('inherited' in merged).toBe(false);
    expect(Reflect.ownKeys(merged)).toEqual(['toString', 'name', symbol]);
    expect({ ...merged }).toEqual({
      toString: 'own',
      name: 'first',
      [symbol]: 'last',
    });
  });

  it('observes replacement of a spread including removed keys and overriding getters', () => {
    let input: { label?: string; count?: number } = { label: 'old' };
    let count = 1;
    const props = mergeProps(() => input, {
      get count() {
        return count;
      },
    });
    expect({ ...props }).toEqual({ label: 'old', count: 1 });
    input = { count: 99 };
    count = 2;
    expect({ ...props }).toEqual({ count: 2 });
    expect('label' in props).toBe(false);
  });
});
