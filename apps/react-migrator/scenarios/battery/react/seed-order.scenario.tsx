// React twin of our Solid case `keeps a native reading that arrived before the seed resolved`
// Upstream lets the late seed win, so that case shows our own change
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
import {
  core,
  delivered,
  holdSeeds,
  level,
  mode,
  releaseSeeds,
  state,
} from '../held-seeds.fixture';
import { mountReactHook } from '../../shared/mount-react.fixture';
import { useBatteryLevel, useBatteryState, useLowPowerMode } from './index';

vi.mock('../core', () => core);

const ROOT_TAG = 962;
const mountHook = hookScreen(hook => mountReactHook(ROOT_TAG, hook));

const HOOKS = [
  {
    name: 'useBatteryLevel',
    hook: useBatteryLevel,
    event: level,
    pushed: { batteryLevel: 0.1 },
    early: 0.1,
    seed: 0.9,
  },
  {
    name: 'useBatteryState',
    hook: useBatteryState,
    event: state,
    pushed: { batteryState: 3 },
    early: 3,
    seed: 2,
  },
  {
    name: 'useLowPowerMode',
    hook: useLowPowerMode,
    event: mode,
    pushed: { lowPowerMode: true },
    early: true,
    seed: false,
  },
];

beforeEach(() => holdSeeds());

describe('a first reading and an event, in either order', () => {
  // The hook subscribes in an effect, so the event is sent until one lands
  const send = (
    row: (typeof HOOKS)[number],
    read: () => unknown,
  ): Promise<void> =>
    vi.waitFor(() => {
      row.event.emit(row.pushed);
      expect(read()).toEqual(row.early);
    });

  it.each(HOOKS)(
    '$name takes the first reading that lands after an event',
    async row => {
      const { read } = mountHook(row.hook);
      await send(row, read);

      releaseSeeds();

      await vi.waitFor(() => expect(read()).toEqual(row.seed));
      await macrotask();
      expect(read()).toEqual(row.seed);
    },
  );

  it.each(HOOKS)(
    '$name takes an event that lands after the first reading',
    async row => {
      const { read } = mountHook(row.hook);
      releaseSeeds();
      await vi.waitFor(() => expect(delivered).toHaveBeenCalled());
      await macrotask();
      expect(read()).toEqual(row.seed);

      await send(row, read);
      // A reading still on its way would undo the event only now
      await macrotask();
      expect(read()).toEqual(row.early);
    },
  );
});
