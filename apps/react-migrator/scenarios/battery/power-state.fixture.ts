// The cases of upstream's `usePowerState`, one list for every framework that mounts it
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMountedHook } from '../shared/mounted-hook.fixture';

const START = { lowPowerMode: false, batteryLevel: -1, batteryState: 0 };
// Each differs from its start value, so a value left at the start cannot pass for a read one
const SEEDED = { lowPowerMode: true, batteryLevel: 0.42, batteryState: 2 };

type IListener = (event: object) => void;

export function nativeEvent() {
  let listener: IListener | undefined;
  const remove = vi.fn();
  return {
    remove,
    subscribe: (next: IListener) => {
      listener = next;
      return { remove };
    },
    emit: (event: object) => listener?.(event),
  };
}

const level = nativeEvent();
const state = nativeEvent();
const mode = nativeEvent();

export const core = {
  getBatteryLevelAsync: async () => SEEDED.batteryLevel,
  getBatteryStateAsync: async () => SEEDED.batteryState,
  isLowPowerModeEnabledAsync: async () => SEEDED.lowPowerMode,
  addBatteryLevelListener: level.subscribe,
  addBatteryStateListener: state.subscribe,
  addLowPowerModeListener: mode.subscribe,
};

const CHANGES = [
  { field: 'batteryLevel', event: level, pushed: { batteryLevel: 0.1 } },
  { field: 'batteryState', event: state, pushed: { batteryState: 3 } },
  { field: 'lowPowerMode', event: mode, pushed: { lowPowerMode: false } },
];

type IMountHook = () => IMountedHook | Promise<IMountedHook>;

export function describePowerState(mountHook: IMountHook): void {
  // A seed that lands after an event wins, as upstream's own does, so events wait for all three
  const mountSeeded = async (): Promise<IMountedHook> => {
    const hook = await mountHook();
    await vi.waitFor(() => expect(hook.read()).toEqual(SEEDED));
    return hook;
  };

  describe('power state, as upstream holds it', () => {
    beforeEach(() => vi.clearAllMocks());

    it('starts at level -1, an unknown state and low power mode off', async () => {
      const { first } = await mountHook();

      expect(first).toEqual(START);
    });

    it('holds all three values it reads on mount', async () => {
      const hook = await mountHook();

      await vi.waitFor(() => expect(hook.read()).toEqual(SEEDED));
    });

    it.each(CHANGES)(
      'moves only $field when its event fires',
      async ({ event, pushed }) => {
        const hook = await mountSeeded();

        event.emit(pushed);

        await vi.waitFor(() =>
          expect(hook.read()).toEqual({ ...SEEDED, ...pushed }),
        );
      },
    );

    it('removes all three subscriptions on unmount', async () => {
      const hook = await mountSeeded();

      hook.unmount();

      await vi.waitFor(() => {
        for (const { remove } of [level, state, mode])
          expect(remove).toHaveBeenCalledTimes(1);
      });
    });
  });
}
