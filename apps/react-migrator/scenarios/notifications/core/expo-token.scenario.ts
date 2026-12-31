// The Expo push token and the automatic server registration, on upstream and every copy
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getExpoPushTokenAsync,
  setAutoServerRegistrationEnabledAsync,
} from './index';

const pushTokenManager = vi.hoisted(() => ({
  getDevicePushTokenAsync: vi.fn(
    async (): Promise<string | null> => 'device-token',
  ),
  addListener: vi.fn(() => ({ remove: vi.fn() })),
}));

const serverRegistrationModule = vi.hoisted(() => ({
  getInstallationIdAsync: vi.fn(async (): Promise<string> => 'INSTALL-ID'),
  getRegistrationInfoAsync: vi.fn(async (): Promise<string | null> => null),
  setRegistrationInfoAsync: vi.fn(
    async (_info: string | null): Promise<void> => undefined,
  ),
}));

vi.mock('./native-modules', () => ({
  pushTokenManager,
  serverRegistrationModule,
}));

const OPTIONS = {
  devicePushToken: { type: 'ios', data: 'apns-token' },
  deviceId: 'DEVICE-1',
  projectId: 'project-1',
  applicationId: 'com.example.app',
  development: true,
};

const SERVER_ANSWER = { data: { expoPushToken: 'ExponentPushToken[abc]' } };

const answering = (body: unknown, isOk = true) =>
  vi.fn(async (_url: string, _init: { method: string; body: string }) => ({
    ok: isOk,
    status: isOk ? 200 : 500,
    statusText: isOk ? 'OK' : 'Server Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  }));

let server = answering(SERVER_ANSWER);

// What the first request carried in its body
function sentBody(): unknown {
  const [, init] = server.mock.calls[0];
  try {
    return JSON.parse(init.body);
  } catch (error) {
    throw new Error('the request body is not JSON', { cause: error });
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  server = answering(SERVER_ANSWER);
  vi.stubGlobal('fetch', server);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getExpoPushTokenAsync', () => {
  it('posts the device, the project and the app to the Expo service and returns its token', async () => {
    const token = await getExpoPushTokenAsync(OPTIONS);

    const [url] = server.mock.calls[0];
    expect(token).toEqual({ type: 'expo', data: 'ExponentPushToken[abc]' });
    expect(url).toBe('https://exp.host/--/api/v2/push/getExpoPushToken');
    expect(sentBody()).toEqual({
      type: 'apns',
      deviceId: 'device-1',
      development: true,
      appId: 'com.example.app',
      deviceToken: 'apns-token',
      projectId: 'project-1',
    });
  });

  it('names an Android device token the way the service does', async () => {
    const devicePushToken = { type: 'android', data: 'fcm-token' };

    await getExpoPushTokenAsync({ ...OPTIONS, devicePushToken });

    expect(sentBody()).toMatchObject({
      type: 'fcm',
      deviceToken: 'fcm-token',
    });
  });

  it('is refused without a project to register the token under', async () => {
    const options = { ...OPTIONS, projectId: undefined };

    await expect(getExpoPushTokenAsync(options)).rejects.toMatchObject({
      code: 'ERR_NOTIFICATIONS_NO_EXPERIENCE_ID',
    });
  });

  it('is refused when the service answers with an error', async () => {
    vi.stubGlobal('fetch', answering({}, false));

    await expect(getExpoPushTokenAsync(OPTIONS)).rejects.toMatchObject({
      code: 'ERR_NOTIFICATIONS_SERVER_ERROR',
    });
  });

  it('is refused when the answer carries no token', async () => {
    vi.stubGlobal('fetch', answering({ data: {} }));

    await expect(getExpoPushTokenAsync(OPTIONS)).rejects.toMatchObject({
      code: 'ERR_NOTIFICATIONS_SERVER_ERROR',
    });
  });
});

describe('the registration after an Expo push token', () => {
  it('turns the automatic server registration on', async () => {
    await getExpoPushTokenAsync(OPTIONS);

    expect(
      serverRegistrationModule.setRegistrationInfoAsync,
    ).toHaveBeenCalledWith(JSON.stringify({ isEnabled: true }));
  });

  it('leaves it alone when the token is registered at an endpoint of the caller', async () => {
    await getExpoPushTokenAsync({ ...OPTIONS, url: 'https://push.test/token' });

    expect(
      serverRegistrationModule.setRegistrationInfoAsync,
    ).not.toHaveBeenCalled();
  });
});

describe('setAutoServerRegistrationEnabledAsync', () => {
  it('keeps what is stored and marks the registration enabled', async () => {
    serverRegistrationModule.getRegistrationInfoAsync.mockResolvedValueOnce(
      JSON.stringify({ token: 'kept' }),
    );

    await setAutoServerRegistrationEnabledAsync(true);

    expect(
      serverRegistrationModule.setRegistrationInfoAsync,
    ).toHaveBeenCalledWith(JSON.stringify({ token: 'kept', isEnabled: true }));
  });

  it('clears the stored registration when it is turned off', async () => {
    await setAutoServerRegistrationEnabledAsync(false);

    expect(
      serverRegistrationModule.setRegistrationInfoAsync,
    ).toHaveBeenCalledWith(null);
  });

  it('is refused when the native side cannot store a registration', async () => {
    const original = serverRegistrationModule.setRegistrationInfoAsync;
    Reflect.set(
      serverRegistrationModule,
      'setRegistrationInfoAsync',
      undefined,
    );

    await expect(
      setAutoServerRegistrationEnabledAsync(true),
    ).rejects.toMatchObject({ code: 'ERR_UNAVAILABLE' });

    Reflect.set(serverRegistrationModule, 'setRegistrationInfoAsync', original);
  });
});
