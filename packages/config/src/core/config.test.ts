import { afterEach, describe, expect, it, vi } from 'vitest';

const mockGetConfig = vi.fn();

const mockModule = {
  getConfig: mockGetConfig,
};

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  delete (globalThis as Record<string, unknown>).__turboModuleProxy;
  delete (globalThis as Record<string, unknown>).nativeModuleProxy;
});

async function loadConfig() {
  return import('./index');
}

describe('@symbiote-native/config', () => {
  it('reads Config from the RNCConfigModule turbo module', async () => {
    (globalThis as Record<string, unknown>).__turboModuleProxy = (name: string) =>
      name === 'RNCConfigModule' ? mockModule : undefined;
    mockGetConfig.mockReturnValueOnce({
      config: { API_URL: 'https://example.com', ENV: 'production' },
    });

    const { Config, default: defaultConfig } = await loadConfig();
    expect(defaultConfig).toBe(Config);
    expect(Config).toEqual({
      API_URL: 'https://example.com',
      ENV: 'production',
    });
    expect(mockGetConfig).toHaveBeenCalledTimes(1);
  });

  it('throws a clear troubleshooting error when RNCConfigModule is missing', async () => {
    await expect(loadConfig()).rejects.toThrow(
      /react-native-config.*RNCConfigModule.*not found/s,
    );
  });
});
