// The hook that holds a native context, and `manipulateAsync`
import { describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { manipulateAsync, useImageManipulator } from './index';

const native = vi.hoisted(() => {
  const image = {
    saveAsync: vi.fn(async () => ({
      uri: 'file:///out.jpg',
      width: 10,
      height: 10,
    })),
    release: vi.fn(),
  };
  const fakeNativeContext = () => {
    const context = {
      resize: vi.fn(() => context),
      rotate: vi.fn(() => context),
      flip: vi.fn(() => context),
      crop: vi.fn(() => context),
      renderAsync: vi.fn(async () => image),
      release: vi.fn(),
    };
    return context;
  };
  return { image, manipulate: vi.fn(fakeNativeContext) };
});
const { image, manipulate } = native;

vi.mock('./native-module', () => ({
  expoImageManipulator: { manipulate: native.manipulate },
}));

const mount = hookScreen(mountTarget);

function lastContext() {
  const { results } = manipulate.mock;
  return results[results.length - 1].value;
}

// A method keeps its parameters bivariant, so a call with the wrong type needs no cast
const unchecked: { manipulate(uri: unknown): Promise<unknown> } = {
  manipulate: manipulateAsync,
};

describe('useImageManipulator', () => {
  it('asks the native module for one context of the source', async () => {
    manipulate.mockClear();
    const mounted = mount(() => useImageManipulator('uri-1'));
    await macrotask();

    expect(manipulate).toHaveBeenCalledTimes(1);
    expect(manipulate).toHaveBeenCalledWith('uri-1');
    expect(mounted.read()).toBe(lastContext());
  });

  it('releases the context when it is unmounted', async () => {
    const mounted = mount(() => useImageManipulator('uri-1'));
    await macrotask();
    const context = lastContext();

    mounted.unmount();

    expect(context.release).toHaveBeenCalledTimes(1);
  });
});

describe('manipulateAsync', () => {
  it('rejects a uri that is not a string', async () => {
    await expect(unchecked.manipulate(123)).rejects.toThrow(/must be a string/);
  });

  it('saves as jpeg and releases both native objects when it is given no actions', async () => {
    image.saveAsync.mockClear();
    const result = await manipulateAsync('file:///a.jpg');

    expect(result).toEqual({ uri: 'file:///out.jpg', width: 10, height: 10 });
    expect(image.saveAsync).toHaveBeenCalledWith({ format: 'jpeg' });
    expect(lastContext().release).toHaveBeenCalled();
    expect(image.release).toHaveBeenCalled();
  });

  it('runs each action on the context it was named for', async () => {
    await manipulateAsync('file:///a.jpg', [
      { resize: { width: 5 } },
      { rotate: 90 },
      { crop: { originX: 0, originY: 0, width: 2, height: 2 } },
    ]);
    const context = lastContext();

    expect(context.resize).toHaveBeenCalledWith({ width: 5 });
    expect(context.rotate).toHaveBeenCalledWith(90);
    expect(context.crop).toHaveBeenCalledWith({
      originX: 0,
      originY: 0,
      width: 2,
      height: 2,
    });
  });

  it('hands the other save options on', async () => {
    image.saveAsync.mockClear();
    await manipulateAsync('file:///a.jpg', [], { compress: 0.5, base64: true });

    expect(image.saveAsync).toHaveBeenCalledWith({
      format: 'jpeg',
      compress: 0.5,
      base64: true,
    });
  });
});
