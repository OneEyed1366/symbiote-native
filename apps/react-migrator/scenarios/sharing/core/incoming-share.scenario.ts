// The hook that follows what other apps shared with this one
import { describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { useIncomingShare } from './index';

const TEXT = { value: 'hello', shareType: 'text', mimeType: 'text/plain' };
const URL = {
  value: 'https://a.test',
  shareType: 'url',
  mimeType: 'text/plain',
};
const RESOLVED = {
  ...TEXT,
  contentUri: null,
  contentType: 'text',
  contentMimeType: null,
  originalName: null,
  contentSize: null,
};

const native = vi.hoisted(() => ({
  getSharedPayloads: vi.fn(),
  getResolvedSharedPayloadsAsync: vi.fn(),
  clearSharedPayloads: vi.fn(),
}));

const appState = vi.hoisted(() => {
  let listener: ((status: string) => void) | undefined;
  return {
    addEventListener: vi.fn((_type: string, next: (status: string) => void) => {
      listener = next;
      return { remove: vi.fn() };
    }),
    emit: (status: string) => listener?.(status),
  };
});

vi.mock('./native-module', () => ({ expoSharing: native }));
vi.mock('react-native', () => ({ AppState: appState }));

const mount = hookScreen(mountTarget);

function shared(payloads: unknown[]) {
  native.getSharedPayloads.mockReturnValue(payloads);
  native.getResolvedSharedPayloadsAsync.mockResolvedValue(
    payloads.length ? [RESOLVED] : [],
  );
}

describe('useIncomingShare', () => {
  it('shows what was shared and resolves it once', async () => {
    shared([TEXT]);
    const mounted = mount(() => useIncomingShare());
    await macrotask();

    expect(mounted.read()).toMatchObject({
      sharedPayloads: [TEXT],
      resolvedSharedPayloads: [RESOLVED],
      isResolving: false,
      error: null,
    });
    expect(native.getResolvedSharedPayloadsAsync).toHaveBeenCalledTimes(1);
  });

  it('resolves nothing when nothing was shared', async () => {
    shared([]);
    native.getResolvedSharedPayloadsAsync.mockClear();
    const mounted = mount(() => useIncomingShare());
    await macrotask();

    expect(mounted.read()).toMatchObject({
      sharedPayloads: [],
      resolvedSharedPayloads: [],
    });
    expect(native.getResolvedSharedPayloadsAsync).not.toHaveBeenCalled();
  });

  it('keeps the error when resolving fails, and ends the resolving state', async () => {
    shared([TEXT]);
    native.getResolvedSharedPayloadsAsync.mockRejectedValue(
      new Error('no access'),
    );
    const mounted = mount(() => useIncomingShare());
    await macrotask();

    expect(mounted.read()).toMatchObject({
      isResolving: false,
      error: new Error('no access'),
    });
  });
});

// Kept apart from the cases above so each block stays short
describe('useIncomingShare and the state of the app', () => {
  it('reads again when the app becomes active, and only resolves a changed payload', async () => {
    shared([TEXT]);
    native.getResolvedSharedPayloadsAsync.mockClear();
    const mounted = mount(() => useIncomingShare());
    await macrotask();

    appState.emit('active');
    await macrotask();
    expect(native.getResolvedSharedPayloadsAsync).toHaveBeenCalledTimes(1);

    shared([TEXT, URL]);
    appState.emit('active');
    await macrotask();

    expect(mounted.read()).toMatchObject({ sharedPayloads: [TEXT, URL] });
    expect(native.getResolvedSharedPayloadsAsync).toHaveBeenCalledTimes(2);
  });

  it('stops listening to the app state when it is unmounted', async () => {
    shared([]);
    const mounted = mount(() => useIncomingShare());
    await macrotask();
    const { value: subscription } = appState.addEventListener.mock.results[0];

    mounted.unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });
});
