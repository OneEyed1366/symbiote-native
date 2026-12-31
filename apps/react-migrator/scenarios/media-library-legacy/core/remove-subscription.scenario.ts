// `removeSubscription` as upstream has it: a hand port may leave it out, a copy has to carry it
import { describe, expect, it, vi } from 'vitest';
import { removeSubscription } from './index';

vi.mock('./native-module', () => ({ expoMediaLibrary: {} }));

describe('removeSubscription', () => {
  it('removes the subscription it is given', () => {
    const remove = vi.fn();

    removeSubscription({ remove });

    expect(remove).toHaveBeenCalledTimes(1);
  });
});
