// The cases of upstream's `useKeepAwake`, one list for every framework that mounts it
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { macrotask } from '../shared/mounted-hook.fixture';
import type { IMountedHook, IMountHook } from '../shared/mounted-hook.fixture';

type IListener = (event: unknown) => void;
type IOptions = {
  listener?: IListener;
  suppressDeactivateWarnings?: boolean;
};

const subscription = { remove: vi.fn() };

export const native = {
  isAvailableAsync: vi.fn(async () => true),
  activate: vi.fn(async (_tag: string): Promise<void> => undefined),
  deactivate: vi.fn(async (_tag: string): Promise<void> => undefined),
  addListenerForTag: vi.fn(
    (_tag: string, _listener: IListener) => subscription,
  ),
};

// What a scenario takes from the copy it runs against
export type IKeepAwakeCopy = {
  useKeepAwake: (tag?: string, options?: IOptions) => void;
  activateKeepAwake: (tag?: string) => Promise<void>;
};

type IMountActivated = (
  tag?: string,
  options?: IOptions,
) => Promise<IMountedHook>;

const tagsOf = (spy: typeof native.activate): string[] =>
  spy.mock.calls.map(([tag]) => tag);

// `mount` runs a hook in the setup of one component, or root
type IKeepAwakeUnit = IKeepAwakeCopy & { mount: IMountHook };

function describeTags(unit: IKeepAwakeUnit, mounted: IMountActivated): void {
  it('activates the tag it is given', async () => {
    await mounted('custom-tag');

    expect(tagsOf(native.activate)).toEqual(['custom-tag']);
  });

  it('releases the tag it is given on unmount', async () => {
    const hook = await mounted('custom-tag');

    hook.unmount();

    await vi.waitFor(() =>
      expect(tagsOf(native.deactivate)).toEqual(['custom-tag']),
    );
  });

  it('releases the very tag it made up when none is given', async () => {
    const hook = await mounted();
    const [made] = tagsOf(native.activate);
    expect(made).toEqual(expect.any(String));

    hook.unmount();

    await vi.waitFor(() => expect(tagsOf(native.deactivate)).toEqual([made]));
  });

  it('makes up two different tags for two calls with none', async () => {
    unit.mount(() => {
      unit.useKeepAwake();
      unit.useKeepAwake();
    });

    await vi.waitFor(() => expect(native.activate).toHaveBeenCalledTimes(2));
    expect(new Set(tagsOf(native.activate)).size).toBe(2);
  });
}

function describeListener(mounted: IMountActivated): void {
  it('adds the listener under the tag once activation resolves', async () => {
    const listener = vi.fn();

    await mounted('custom-tag', { listener });

    await vi.waitFor(() =>
      expect(native.addListenerForTag).toHaveBeenCalledWith(
        'custom-tag',
        listener,
      ),
    );
  });

  it('adds no listener when none is given', async () => {
    await mounted('custom-tag');
    await macrotask();

    expect(native.addListenerForTag).not.toHaveBeenCalled();
  });

  it('adds no listener when unmounted before activation resolves', async () => {
    let resolveActivation: () => void = () => undefined;
    native.activate.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveActivation = resolve;
        }),
    );
    const hook = await mounted('custom-tag', { listener: vi.fn() });

    hook.unmount();
    await macrotask();
    resolveActivation();
    await macrotask();

    expect(native.addListenerForTag).not.toHaveBeenCalled();
  });

  it('adds no listener when activation fails', async () => {
    native.activate.mockRejectedValueOnce(new Error('activation failed'));

    await mounted('custom-tag', { listener: vi.fn() });
    await macrotask();

    expect(native.addListenerForTag).not.toHaveBeenCalled();
  });
}

// Upstream drops what `addListenerForTag` hands back, so a copy that removed it would differ
function describeSubscription(mounted: IMountActivated): void {
  it('keeps the listener subscription on unmount, as upstream does', async () => {
    const hook = await mounted('custom-tag', { listener: vi.fn() });
    await vi.waitFor(() => expect(native.addListenerForTag).toHaveBeenCalled());

    hook.unmount();
    await vi.waitFor(() => expect(native.deactivate).toHaveBeenCalled());
    await macrotask();

    expect(subscription.remove).not.toHaveBeenCalled();
  });
}

function describeFailedRelease(mounted: IMountActivated): void {
  describe('a release that fails', () => {
    const unhandled = vi.fn();

    beforeEach(() => {
      process.on('unhandledRejection', unhandled);
    });

    afterEach(() => {
      process.off('unhandledRejection', unhandled);
    });

    it('is swallowed when told to suppress its warnings', async () => {
      native.deactivate.mockRejectedValueOnce(new Error('release failed'));
      const hook = await mounted('custom-tag', {
        suppressDeactivateWarnings: true,
      });

      hook.unmount();

      await vi.waitFor(() => expect(native.deactivate).toHaveBeenCalled());
      await macrotask();
      expect(unhandled).not.toHaveBeenCalled();
    });
  });
}

function describeDeprecatedCall(unit: IKeepAwakeUnit): void {
  describe('the deprecated activateKeepAwake', () => {
    it('warns and activates the tag', async () => {
      vi.clearAllMocks();
      const warn = vi.spyOn(console, 'warn').mockReturnValue();

      await unit.activateKeepAwake('old-tag');

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('deprecated'));
      expect(tagsOf(native.activate)).toEqual(['old-tag']);
      warn.mockRestore();
    });
  });
}

export function describeKeepAwake(
  mount: IMountHook,
  copy: IKeepAwakeCopy,
): void {
  const unit = { ...copy, mount };
  const mounted: IMountActivated = async (tag, options) => {
    const hook = unit.mount(() => unit.useKeepAwake(tag, options));
    await vi.waitFor(() => expect(native.activate).toHaveBeenCalled());
    return hook;
  };

  describe('keep awake, as upstream holds it', () => {
    beforeEach(() => vi.clearAllMocks());

    describeTags(unit, mounted);
    describeListener(mounted);
    describeSubscription(mounted);
    describeFailedRelease(mounted);
  });

  describeDeprecatedCall(unit);
}
