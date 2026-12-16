// The hooks that hold a native player, playlist or recorder, and the two that follow a status
import { describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import {
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioPlaylist,
  useAudioPlaylistStatus,
  useAudioRecorder,
  useAudioSampleListener,
  useAudioStream,
} from './index';

// Kept apart from `native` so each stays short: the part every native object has in common
const { Emitter } = vi.hoisted(() => {
  class NativeObject {
    listeners = new Map<string, (payload: unknown) => void>();
    removed: string[] = [];
    released = false;
    addListener(name: string, listener: (payload: unknown) => void) {
      this.listeners.set(name, listener);
      return { remove: () => void this.removed.push(name) };
    }
    emit(name: string, payload: unknown) {
      this.listeners.get(name)?.(payload);
    }
    release() {
      this.released = true;
    }
  }
  return { Emitter: NativeObject };
});
type IEmitter = InstanceType<typeof Emitter>;

const native = vi.hoisted(() => {
  class AudioPlayer extends Emitter {
    id = 1;
    currentStatus = { playing: false };
    constructor(
      readonly source: unknown,
      readonly updateInterval: number,
      readonly keepAudioSessionActive: boolean,
      readonly preferredForwardBufferDuration: number,
    ) {
      super();
    }
  }
  class AudioPlaylist extends Emitter {
    id = 2;
    currentStatus = { currentIndex: 0 };
    constructor(
      readonly sources: unknown[],
      readonly updateInterval: number,
      readonly loop: string,
    ) {
      super();
    }
  }
  // The recorder a hook made, as a hook hands it on through the framework's own box
  const made: { recorder: IEmitter | undefined } = { recorder: undefined };
  class AudioRecorder extends Emitter {
    id = 3;
    constructor() {
      super();
      made.recorder = this;
    }
  }
  return { AudioPlayer, AudioPlaylist, AudioRecorder, made };
});

const stream = vi.hoisted(() => {
  const made: { current: IEmitter | undefined; options: unknown } = {
    current: undefined,
    options: undefined,
  };
  class AudioStream extends Emitter {
    id = 4;
    constructor(options: unknown) {
      super();
      made.current = this;
      made.options = options;
    }
  }
  return { AudioStream, made };
});

vi.mock('./native-module', () => ({
  expoAudio: {
    AudioPlayer: native.AudioPlayer,
    AudioPlaylist: native.AudioPlaylist,
    AudioRecorder: native.AudioRecorder,
    AudioStream: stream.AudioStream,
  },
}));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-modules-core', () => ({ Platform: { OS: 'ios' } }));

// A source of a number is resolved by the asset package, which has native parts
vi.mock('@symbiote-native/asset', () => ({
  Asset: Object.assign(class {}, { fromURI: vi.fn(), fromModule: vi.fn() }),
}));

const mount = hookScreen(mountTarget);

describe('useAudioPlayerStatus', () => {
  it('starts from the status the player has and follows playbackStatusUpdate', async () => {
    const player = new native.AudioPlayer(null, 500, false, 0);
    const mounted = mount(() => useAudioPlayerStatus(player));
    await macrotask();

    expect(mounted.read()).toEqual({ playing: false });

    player.emit('playbackStatusUpdate', { playing: true });
    await macrotask();

    expect(mounted.read()).toEqual({ playing: true });
  });

  it('stops listening once it is unmounted', async () => {
    const player = new native.AudioPlayer(null, 500, false, 0);
    const mounted = mount(() => useAudioPlayerStatus(player));
    await macrotask();

    mounted.unmount();

    expect(player.removed).toEqual(['playbackStatusUpdate']);
  });
});

describe('useAudioPlaylistStatus', () => {
  it('starts from the status the playlist has and follows playlistStatusUpdate', async () => {
    const playlist = new native.AudioPlaylist([], 500, 'none');
    const mounted = mount(() => useAudioPlaylistStatus(playlist));
    await macrotask();

    expect(mounted.read()).toEqual({ currentIndex: 0 });

    playlist.emit('playlistStatusUpdate', { currentIndex: 2 });
    await macrotask();

    expect(mounted.read()).toEqual({ currentIndex: 2 });
  });
});

describe('useAudioPlayer', () => {
  it('makes one native player with the documented defaults', async () => {
    const mounted = mount(() => useAudioPlayer('a.mp3'));
    await macrotask();

    expect(mounted.read()).toMatchObject({
      source: { uri: 'a.mp3' },
      updateInterval: 500,
      keepAudioSessionActive: false,
      preferredForwardBufferDuration: 0,
    });
  });

  it('releases the player when it is unmounted', async () => {
    const mounted = mount(() => useAudioPlayer(null));
    await macrotask();
    const player = mounted.read();

    mounted.unmount();

    expect(player).toMatchObject({ released: true });
  });
});

describe('useAudioPlaylist', () => {
  it('makes one native playlist from the resolved sources', async () => {
    const mounted = mount(() =>
      useAudioPlaylist({ sources: ['a.mp3'], loop: 'all' }),
    );
    await macrotask();

    expect(mounted.read()).toMatchObject({
      sources: [{ uri: 'a.mp3' }],
      updateInterval: 500,
      loop: 'all',
    });
  });
});

describe('useAudioSampleListener', () => {
  const samplingPlayer = (isSupported: boolean) =>
    Object.assign(new native.AudioPlayer(null, 500, false, 0), {
      isAudioSamplingSupported: isSupported,
      setAudioSamplingEnabled: vi.fn(),
    });

  it('turns sampling on and hands audioSampleUpdate to the listener', async () => {
    const player = samplingPlayer(true);
    const listener = vi.fn();
    mount(() => useAudioSampleListener(player, listener));
    await macrotask();

    player.emit('audioSampleUpdate', { timestamp: 1 });

    expect(player.setAudioSamplingEnabled).toHaveBeenCalledWith(true);
    expect(listener).toHaveBeenCalledWith({ timestamp: 1 });
  });

  it('does nothing on a player that cannot sample', async () => {
    const player = samplingPlayer(false);
    mount(() => useAudioSampleListener(player, vi.fn()));
    await macrotask();

    expect(player.setAudioSamplingEnabled).not.toHaveBeenCalled();
    expect(player.listeners.size).toBe(0);
  });
});

describe('useAudioStream', () => {
  it('makes one stream with the documented defaults', async () => {
    mount(() => useAudioStream());
    await macrotask();

    expect(stream.made.options).toEqual({
      sampleRate: 48_000,
      channels: 1,
      encoding: 'float32',
    });
  });

  it('follows audioStreamStatus and hands audioStreamBuffer to onBuffer', async () => {
    const onBuffer = vi.fn();
    const mounted = mount(() => useAudioStream({ onBuffer }));
    await macrotask();

    stream.made.current?.emit('audioStreamStatus', { isStreaming: true });
    stream.made.current?.emit('audioStreamBuffer', { samples: [] });
    await macrotask();

    expect(mounted.read()).toMatchObject({ isStreaming: true });
    expect(onBuffer).toHaveBeenCalledWith({ samples: [] });
  });

  it('releases the stream when it is unmounted', async () => {
    const mounted = mount(() => useAudioStream());
    await macrotask();

    mounted.unmount();

    expect(stream.made.current).toMatchObject({ released: true });
  });
});

describe('useAudioRecorder', () => {
  it('hands recording status updates to the listener and releases the recorder', async () => {
    const listener = vi.fn();
    const mounted = mount(() => useAudioRecorder({}, listener));
    await macrotask();

    native.made.recorder?.emit('recordingStatusUpdate', { isFinished: false });
    mounted.unmount();

    expect(listener).toHaveBeenCalledWith({ isFinished: false });
    expect(native.made.recorder).toMatchObject({ released: true });
  });
});
