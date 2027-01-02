// The Solid copy of `usePowerState` under the shared cases
import { afterEach, vi } from 'vitest';
import { mountSolidHook } from '../../shared/mount-solid.fixture';
import type { IMountedHook } from '../../shared/mounted-hook.fixture';
import { core, describePowerState } from '../power-state.fixture';
import { usePowerState } from './index';

vi.mock('../core', () => core);

let mounted: IMountedHook | undefined;

afterEach(() => mounted?.unmount());

describePowerState(() => {
  mounted = mountSolidHook(usePowerState);
  return mounted;
});
