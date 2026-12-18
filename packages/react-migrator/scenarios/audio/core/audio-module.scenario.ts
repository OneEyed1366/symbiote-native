// The functions of the audio module that call native and fold their arguments first
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllPreloadedSources,
  clearPreloadedSource,
  getPreloadedSources,
  getRecordingPermissionsAsync,
  preload,
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from './index';

const { GRANTED_PERMISSION, native, mockPlatform } = vi.hoisted(() => {
  const granted = {
    status: 'granted',
    expires: 'never',
    granted: true,
    canAskAgain: true,
  };
  const platform: { OS: 'ios' | 'android' } = { OS: 'ios' };
  return {
    GRANTED_PERMISSION: granted,
    mockPlatform: platform,
    native: {
      setIsAudioActiveAsync: vi.fn(async () => undefined),
      setAudioModeAsync: vi.fn(async () => undefined),
      requestRecordingPermissionsAsync: vi.fn(async () => granted),
      requestNotificationPermissionsAsync: vi.fn(async () => granted),
      getRecordingPermissionsAsync: vi.fn(async () => granted),
      preload: vi.fn(async () => undefined),
      clearPreloadedSource: vi.fn(async () => undefined),
      clearAllPreloadedSources: vi.fn(async () => undefined),
      getPreloadedSources: vi.fn(async () => ['a.mp3']),
    },
  };
});

// Upstream patches the prototype of the native player while it loads
vi.mock('./native-module', () => ({
  expoAudio: {
    ...native,
    AudioPlayer: class {
      replace() {}
      setPlaybackRate() {}
    },
    AudioRecorder: class {},
    AudioPlaylist: class {},
  },
}));

// A source of a number or a uri is resolved by the asset package, which has native parts
vi.mock('@symbiote-native/asset', () => {
  class FakeAsset {
    name = '';
    uri = '';
    localUri: string | null = null;
    downloadAsync = vi.fn(async () => {});
  }
  return {
    Asset: Object.assign(FakeAsset, {
      fromURI: vi.fn(() => new FakeAsset()),
      fromModule: vi.fn(() => new FakeAsset()),
    }),
  };
});

vi.mock('expo-modules-core', () => ({ Platform: mockPlatform }));

beforeEach(() => {
  mockPlatform.OS = 'ios';
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('setIsAudioActiveAsync / getRecordingPermissionsAsync / requestRecordingPermissionsAsync', () => {
  it('delegate straight to native', async () => {
    await setIsAudioActiveAsync(false);
    expect(native.setIsAudioActiveAsync).toHaveBeenCalledWith(false);

    await expect(getRecordingPermissionsAsync()).resolves.toEqual(
      GRANTED_PERMISSION,
    );
    await expect(requestRecordingPermissionsAsync()).resolves.toEqual(
      GRANTED_PERMISSION,
    );
  });
});

describe('setAudioModeAsync', () => {
  it('forwards the mode object unchanged on iOS', async () => {
    mockPlatform.OS = 'ios';
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    expect(native.setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true,
      allowsRecording: true,
    });
  });

  it('drops iOS-only fields (allowsRecording) on Android', async () => {
    mockPlatform.OS = 'android';
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldPlayInBackground: true,
    });
    expect(native.setAudioModeAsync).toHaveBeenCalledWith({
      shouldPlayInBackground: true,
      shouldRouteThroughEarpiece: undefined,
      interruptionMode: undefined,
      allowsBackgroundRecording: undefined,
      playsInSilentMode: true,
    });
  });

  it('falls back to the deprecated interruptionModeAndroid on Android', async () => {
    mockPlatform.OS = 'android';
    await setAudioModeAsync({ interruptionModeAndroid: 'duckOthers' });
    expect(native.setAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ interruptionMode: 'duckOthers' }),
    );
  });

  it('prefers interruptionMode over the deprecated field', async () => {
    mockPlatform.OS = 'android';
    await setAudioModeAsync({
      interruptionMode: 'doNotMix',
      interruptionModeAndroid: 'duckOthers',
    });
    expect(native.setAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ interruptionMode: 'doNotMix' }),
    );
  });
});

describe('requestNotificationPermissionsAsync', () => {
  it('delegates to native on Android', async () => {
    mockPlatform.OS = 'android';
    await expect(requestNotificationPermissionsAsync()).resolves.toEqual(
      GRANTED_PERMISSION,
    );
    expect(native.requestNotificationPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('rejects on iOS without calling through', async () => {
    mockPlatform.OS = 'ios';
    await expect(requestNotificationPermissionsAsync()).rejects.toThrow(
      'expo-audio: `requestNotificationPermissionsAsync` is only available on Android.',
    );
    expect(native.requestNotificationPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('preload / clearPreloadedSource', () => {
  it('resolves the source and applies the default buffer duration', async () => {
    await preload('a.mp3');
    expect(native.preload).toHaveBeenCalledWith({ uri: 'a.mp3' }, 10);
  });

  it('honors an explicit preferredForwardBufferDuration', async () => {
    await preload('a.mp3', { preferredForwardBufferDuration: 30 });
    expect(native.preload).toHaveBeenCalledWith({ uri: 'a.mp3' }, 30);
  });

  it('no-ops on a null source without calling through', async () => {
    await preload(null);
    await clearPreloadedSource(null);
    expect(native.preload).not.toHaveBeenCalled();
    expect(native.clearPreloadedSource).not.toHaveBeenCalled();
  });

  it('clearPreloadedSource resolves the source before delegating', async () => {
    await clearPreloadedSource('a.mp3');
    expect(native.clearPreloadedSource).toHaveBeenCalledWith({
      uri: 'a.mp3',
    });
  });
});

describe('clearAllPreloadedSources / getPreloadedSources', () => {
  it('delegate straight to native', async () => {
    await clearAllPreloadedSources();
    expect(native.clearAllPreloadedSources).toHaveBeenCalledTimes(1);

    await expect(getPreloadedSources()).resolves.toEqual(['a.mp3']);
  });
});
