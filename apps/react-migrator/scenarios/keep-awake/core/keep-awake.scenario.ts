// `useKeepAwake` under the shared cases: on upstream under React and on the copy of every target
import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { describeKeepAwake, native } from '../keep-awake.fixture';
import { activateKeepAwake, useKeepAwake } from './index';

vi.mock('./native-module', () => ({ expoKeepAwake: native }));

describeKeepAwake(hookScreen(mountTarget), {
  useKeepAwake,
  activateKeepAwake,
});
