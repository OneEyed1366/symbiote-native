// The screen a scenario file's cases run on
import { afterEach, beforeEach } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';

// A fresh recording fabric for each case, and whatever the case mounted is taken down after it
export function hookScreen(mountHook: IMountHook): IMountHook {
  const fabric = installRecordingFabric();
  let last: IMountedHook | undefined;
  beforeEach(() => fabric.reset());
  afterEach(() => {
    last?.unmount();
    last = undefined;
  });
  return hook => {
    last = mountHook(hook);
    return last;
  };
}
