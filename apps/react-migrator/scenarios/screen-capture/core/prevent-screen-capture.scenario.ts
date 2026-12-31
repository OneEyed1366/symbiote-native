// `usePreventScreenCapture` as upstream has it: the key is kept in JS, native takes none
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
import { usePreventScreenCapture } from './index';

const native = vi.hoisted(() => ({
  preventScreenCapture: vi.fn(),
  allowScreenCapture: vi.fn(),
}));

vi.mock('./native-module', () => ({ expoScreenCapture: native }));

const mount = hookScreen(mountTarget);

// A key held by an earlier case would hide the call, so each case takes keys of its own
describe('usePreventScreenCapture', () => {
  beforeEach(() => vi.clearAllMocks());

  it('prevents capture while mounted and allows it again once unmounted', async () => {
    const mounted = mount(() => usePreventScreenCapture('single'));
    await macrotask();

    expect(native.preventScreenCapture).toHaveBeenCalledTimes(1);
    expect(native.allowScreenCapture).not.toHaveBeenCalled();

    mounted.unmount();
    await macrotask();

    expect(native.allowScreenCapture).toHaveBeenCalledTimes(1);
  });

  it('asks native once for two holders of the same key', async () => {
    mount(() => {
      usePreventScreenCapture('shared');
      usePreventScreenCapture('shared');
    });
    await macrotask();

    expect(native.preventScreenCapture).toHaveBeenCalledTimes(1);
  });

  it('allows capture only when the last of two keys is released', async () => {
    const mounted = mount(() => {
      usePreventScreenCapture('first');
      usePreventScreenCapture('second');
    });
    await macrotask();

    mounted.unmount();
    await macrotask();

    expect(native.allowScreenCapture).toHaveBeenCalledTimes(1);
  });
});
