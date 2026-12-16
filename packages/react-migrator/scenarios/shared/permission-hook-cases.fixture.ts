// The cases of upstream's `usePermissions` tuple, for a package whose native calls the caller fakes
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { macrotask } from './mounted-hook.fixture';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';

const FETCHED = { status: 'undetermined' };
const ASKED = { status: 'granted' };

type ITuple = [unknown, () => Promise<unknown>, () => Promise<unknown>];

type IPermissionCases = {
  usePermissions: (options?: { get?: boolean; request?: boolean }) => unknown;
  // The faked native module the hook calls through, set up by the scenario
  native: {
    getPermissionsAsync: ReturnType<typeof vi.fn>;
    requestPermissionsAsync: ReturnType<typeof vi.fn>;
  };
  mount: IMountHook;
};

function tupleOf(mounted: IMountedHook): ITuple {
  const value = mounted.read();
  if (!Array.isArray(value) || value.length !== 3)
    throw new Error('the hook handed back no 3-tuple');
  const [status, request, get] = value;
  return [status, request, get];
}

function dropsAnswerAfterUnmount(cases: IPermissionCases): void {
  const { usePermissions, native, mount } = cases;
  it('drops an answer that arrives after it, so the status stays as it was', async () => {
    let answer: (value: unknown) => void = () => undefined;
    native.getPermissionsAsync.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    const mounted = mount(() => usePermissions());
    await macrotask();

    mounted.unmount();
    answer(FETCHED);
    await macrotask();

    expect(tupleOf(mounted)[0]).toBeNull();
  });
}

function fetchesOnMount(cases: IPermissionCases): void {
  const { usePermissions, native, mount } = cases;
  it.each([
    {
      title: 'fetches it once, without asking the user',
      options: undefined,
      status: FETCHED,
      used: native.getPermissionsAsync,
      unused: native.requestPermissionsAsync,
    },
    {
      title: 'asks the user instead of fetching when told to request',
      options: { request: true },
      status: ASKED,
      used: native.requestPermissionsAsync,
      unused: native.getPermissionsAsync,
    },
  ])('starts with no status, then $title', async each => {
    const mounted = mount(() => usePermissions(each.options));
    expect(tupleOf(mounted)[0]).toBeNull();

    await macrotask();

    expect(tupleOf(mounted)[0]).toEqual(each.status);
    expect(each.used).toHaveBeenCalledTimes(1);
    expect(each.unused).not.toHaveBeenCalled();
  });

  it('does neither on mount with `get` off', async () => {
    const mounted = mount(() => usePermissions({ get: false }));

    await macrotask();

    expect(tupleOf(mounted)[0]).toBeNull();
    expect(native.getPermissionsAsync).not.toHaveBeenCalled();
    expect(native.requestPermissionsAsync).not.toHaveBeenCalled();
  });
}

function handsBackMethods(cases: IPermissionCases): void {
  const { usePermissions, mount } = cases;
  it('hands back a request whose answer becomes the status', async () => {
    const mounted = mount(() => usePermissions());
    await macrotask();

    await tupleOf(mounted)[1]();
    await macrotask();

    expect(tupleOf(mounted)[0]).toEqual(ASKED);
  });

  it('hands back a get that reads the status again', async () => {
    const mounted = mount(() => usePermissions({ get: false }));

    await tupleOf(mounted)[2]();
    await macrotask();

    expect(tupleOf(mounted)[0]).toEqual(FETCHED);
  });
}

export function permissionHookCases(cases: IPermissionCases): void {
  const { native } = cases;
  beforeEach(() => {
    vi.clearAllMocks();
    native.getPermissionsAsync.mockResolvedValue(FETCHED);
    native.requestPermissionsAsync.mockResolvedValue(ASKED);
  });
  describe('usePermissions once the hook is gone', () =>
    dropsAnswerAfterUnmount(cases));
  describe('usePermissions', () => {
    fetchesOnMount(cases);
    handsBackMethods(cases);
  });
}
