// `useScreenshotListener` as upstream has it: it subscribes to the native `onScreenshot` event
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
import { useScreenshotListener } from './index';

const native = vi.hoisted(() => ({ addListener: vi.fn() }));

vi.mock('./native-module', () => ({
  expoScreenCapture: native,
  ON_SCREENSHOT_EVENT_NAME: 'onScreenshot',
}));

const mount = hookScreen(mountTarget);
const remove = vi.fn();

describe('useScreenshotListener', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.addListener.mockReturnValue({ remove });
  });

  it('hands every screenshot to the listener once it is mounted', async () => {
    const listener = vi.fn();
    mount(() => useScreenshotListener(listener));
    await macrotask();

    expect(native.addListener).toHaveBeenCalledTimes(1);
    const [event, subscribed] = native.addListener.mock.calls[0];
    expect(event).toBe('onScreenshot');

    subscribed();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('removes the subscription once unmounted', async () => {
    const mounted = mount(() => useScreenshotListener(vi.fn()));
    await macrotask();
    expect(remove).not.toHaveBeenCalled();

    mounted.unmount();
    await macrotask();

    expect(remove).toHaveBeenCalledTimes(1);
  });
});
