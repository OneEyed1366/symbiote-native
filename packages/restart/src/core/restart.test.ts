import { afterEach, describe, expect, it, vi } from 'vitest';

const mockRestart = vi.fn();
const mockLegacyRestart = vi.fn();
const mockGetReason = vi.fn();

const mockModule = {
  restart: mockRestart,
  Restart: mockLegacyRestart,
  getReason: mockGetReason,
};

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  delete (globalThis as Record<string, unknown>).__turboModuleProxy;
  delete (globalThis as Record<string, unknown>).nativeModuleProxy;
});

async function loadRestart() {
  return import('./index');
}

describe('@symbiote-native/restart', () => {
  it('forwards restart, Restart, and getReason to the RNRestart turbo module', async () => {
    (globalThis as Record<string, unknown>).__turboModuleProxy = (name: string) =>
      name === 'RNRestart' ? mockModule : undefined;
    mockGetReason.mockResolvedValueOnce('theme-change');

    const { default: RNRestart, RNRestart: named } = await loadRestart();
    expect(named).toBe(RNRestart);

    RNRestart.restart();
    expect(mockRestart).toHaveBeenCalledWith(null);

    RNRestart.restart('user-reset');
    expect(mockRestart).toHaveBeenCalledWith('user-reset');

    RNRestart.Restart();
    expect(mockLegacyRestart).toHaveBeenCalledWith(null);

    RNRestart.Restart('legacy-reset');
    expect(mockLegacyRestart).toHaveBeenCalledWith('legacy-reset');

    await expect(RNRestart.getReason()).resolves.toBe('theme-change');
    expect(mockGetReason).toHaveBeenCalledTimes(1);
  });

  it('throws a clear linking error when RNRestart is unavailable', async () => {
    const { default: RNRestart } = await loadRestart();
    expect(() => RNRestart.restart()).toThrow(/react-native-restart.*linked/s);
    expect(() => RNRestart.Restart()).toThrow(/react-native-restart.*linked/s);
    expect(() => RNRestart.getReason()).toThrow(/react-native-restart.*linked/s);
  });
});
