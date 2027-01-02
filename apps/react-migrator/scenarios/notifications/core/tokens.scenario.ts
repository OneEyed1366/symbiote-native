// Device push tokens, their listener and unregistering, on upstream and every copy
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPushTokenListener,
  getDevicePushTokenAsync,
  unregisterForNotificationsAsync,
} from './index';

type IListener = (event: unknown) => void;

const pushTokenManager = vi.hoisted(() => {
  const listeners = new Map<string, Set<IListener>>();
  return {
    getDevicePushTokenAsync: vi.fn(
      async (): Promise<string | null> => 'device-token',
    ),
    unregisterForNotificationsAsync: vi.fn(
      async (): Promise<void> => undefined,
    ),
    addListener: vi.fn((event: string, listener: IListener) => {
      const held = listeners.get(event) ?? new Set<IListener>();
      held.add(listener);
      listeners.set(event, held);
      return { remove: vi.fn(() => void held.delete(listener)) };
    }),
    emit(event: string, payload: unknown): void {
      for (const listener of listeners.get(event) ?? []) listener(payload);
    },
  };
});

// Persisted registration is read as the entry loads, and nothing is stored
const serverRegistrationModule = vi.hoisted(() => ({
  getInstallationIdAsync: vi.fn(async (): Promise<string> => 'install-id'),
  getRegistrationInfoAsync: vi.fn(async (): Promise<string | null> => null),
  setRegistrationInfoAsync: vi.fn(
    async (_info: string | null): Promise<void> => undefined,
  ),
}));

vi.mock('./native-modules', () => ({
  pushTokenManager,
  serverRegistrationModule,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// The runtime's error for a module that lacks the method, whatever the platform
const UNAVAILABLE = { code: 'ERR_UNAVAILABLE' };

describe('getDevicePushTokenAsync', () => {
  it('resolves with the token the native side hands out, and the platform it came from', async () => {
    expect(await getDevicePushTokenAsync()).toEqual({
      type: 'ios',
      data: 'device-token',
    });
  });

  it('asks the native side once for callers that arrive while a request is pending', async () => {
    let finish: (token: string) => void = () => undefined;
    pushTokenManager.getDevicePushTokenAsync.mockImplementationOnce(
      () => new Promise<string>(resolve => (finish = resolve)),
    );

    const first = getDevicePushTokenAsync();
    const second = getDevicePushTokenAsync();
    finish('shared');

    expect(await Promise.all([first, second])).toEqual([
      { type: 'ios', data: 'shared' },
      { type: 'ios', data: 'shared' },
    ]);
    expect(pushTokenManager.getDevicePushTokenAsync).toHaveBeenCalledTimes(1);
  });

  it('is refused when the native side cannot hand out a token', async () => {
    const original = pushTokenManager.getDevicePushTokenAsync;
    Reflect.set(pushTokenManager, 'getDevicePushTokenAsync', undefined);

    await expect(getDevicePushTokenAsync()).rejects.toMatchObject(UNAVAILABLE);

    Reflect.set(pushTokenManager, 'getDevicePushTokenAsync', original);
  });
});

describe('addPushTokenListener', () => {
  it('hands on each new token with the platform it came from', () => {
    const seen = vi.fn();

    addPushTokenListener(seen);
    pushTokenManager.emit('onDevicePushToken', { devicePushToken: 'fresh' });

    expect(seen).toHaveBeenCalledWith({ data: 'fresh', type: 'ios' });
  });

  it('stops handing tokens on once the subscription is removed', () => {
    const seen = vi.fn();

    addPushTokenListener(seen).remove();
    pushTokenManager.emit('onDevicePushToken', { devicePushToken: 'late' });

    expect(seen).not.toHaveBeenCalled();
  });
});

describe('unregisterForNotificationsAsync', () => {
  it('asks the native side to unregister', async () => {
    await unregisterForNotificationsAsync();

    expect(
      pushTokenManager.unregisterForNotificationsAsync,
    ).toHaveBeenCalledTimes(1);
  });

  it('is refused when the native side cannot unregister', async () => {
    const original = pushTokenManager.unregisterForNotificationsAsync;
    Reflect.set(pushTokenManager, 'unregisterForNotificationsAsync', undefined);

    await expect(unregisterForNotificationsAsync()).rejects.toMatchObject(
      UNAVAILABLE,
    );

    Reflect.set(pushTokenManager, 'unregisterForNotificationsAsync', original);
  });
});
