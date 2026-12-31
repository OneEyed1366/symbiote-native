// Which of the first reading and a native event `useNetworkState` keeps, as upstream has it
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { macrotask } from '../shared/mounted-hook.fixture';
import type { IMountHook, IMountedHook } from '../shared/mounted-hook.fixture';

type IListener = (event: unknown) => void;

const FIRST_READING = { type: 'WIFI', isConnected: true };
const EVENT = { type: 'CELLULAR', isConnected: false };

// Filled by the fake: the way to answer the reading, and the listener it was given
const held: { answer?: () => void; listener?: IListener } = {};

export const native = {
  getNetworkStateAsync: vi.fn(
    () =>
      new Promise(resolve => {
        held.answer = () => resolve(FIRST_READING);
      }),
  ),
  addListener: vi.fn((_name: string, listener: IListener) => {
    held.listener = listener;
    return { remove: vi.fn() };
  }),
};

// A hook may subscribe in an effect, which runs a tick after the mount
async function mountListening(
  mount: IMountHook,
  hook: () => unknown,
): Promise<IMountedHook> {
  const mounted = mount(hook);
  await vi.waitFor(() => expect(held.listener).toBeDefined());
  return mounted;
}

const reads = (mounted: IMountedHook, state: object): Promise<void> =>
  vi.waitFor(() => expect(mounted.read()).toEqual(state));

export function describeNetworkState(
  mount: IMountHook,
  useNetworkState: () => unknown,
): void {
  describe('the first reading and an event, in either order', () => {
    beforeEach(() => {
      held.answer = undefined;
      held.listener = undefined;
    });

    it('takes the first reading even when it lands after an event', async () => {
      const mounted = await mountListening(mount, useNetworkState);
      held.listener?.(EVENT);
      await reads(mounted, EVENT);

      held.answer?.();

      await reads(mounted, FIRST_READING);
    });

    it('takes an event that lands after the first reading', async () => {
      const mounted = await mountListening(mount, useNetworkState);
      held.answer?.();
      await reads(mounted, FIRST_READING);

      held.listener?.(EVENT);
      // A reading still on its way would undo the event only now
      await macrotask();

      await reads(mounted, EVENT);
    });
  });
}
