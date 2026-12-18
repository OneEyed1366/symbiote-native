// The cases of upstream's navigation bar calls and `useVisibility`, one list for every framework
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { macrotask } from '../shared/mounted-hook.fixture';
import type { IMountHook } from '../shared/mounted-hook.fixture';
import type { IMountComponent } from '../shared/mounted-component.fixture';

type IVisibility = 'visible' | 'hidden';
type IListener = (event: { visibility: IVisibility }) => void;

const subscription = { remove: vi.fn() };

export const native = {
  setStyle: vi.fn(async (_style: string): Promise<void> => undefined),
  setHidden: vi.fn(async (_hidden: boolean): Promise<void> => undefined),
  getVisibilityAsync: vi.fn(async (): Promise<IVisibility> => 'visible'),
  addListener: vi.fn((_event: string, _listener: IListener) => subscription),
};

// What a scenario takes from the copy it runs against
export type INavigationBarCopy = {
  useVisibility: () => IVisibility | null;
  getVisibilityAsync: () => Promise<IVisibility>;
  setVisibilityAsync: (visibility: IVisibility) => Promise<void>;
  addVisibilityListener: (listener: IListener) => { remove: () => void };
  setStyle: (style: 'light' | 'dark') => void;
  NavigationBar: unknown;
};

// The listener `useVisibility` handed the native module last
const lastListener = (): IListener => {
  const [, listener] = native.addListener.mock.lastCall ?? [];
  if (listener === undefined) throw new Error('no listener was added');
  return listener;
};

function describeCalls(unit: INavigationBarCopy): void {
  it('reads the visibility from the native module', async () => {
    native.getVisibilityAsync.mockResolvedValueOnce('hidden');

    await expect(unit.getVisibilityAsync()).resolves.toBe('hidden');
  });

  it.each([
    ['hidden', true],
    ['visible', false],
  ] as const)(
    'sends %s to the native module as hidden=%s',
    async (visibility, hidden) => {
      await unit.setVisibilityAsync(visibility);

      expect(native.setHidden).toHaveBeenCalledWith(hidden);
    },
  );

  it('adds a listener of the visibility change event to the native module', () => {
    const listener = vi.fn();

    const added = unit.addVisibilityListener(listener);

    expect(native.addListener).toHaveBeenCalledWith(
      'ExpoNavigationBar.didChange',
      listener,
    );
    expect(added).toBe(subscription);
  });

  it('tells the native module a style once, and again only when it changes', () => {
    unit.setStyle('dark');
    unit.setStyle('dark');
    unit.setStyle('light');

    expect(native.setStyle.mock.calls).toEqual([['dark'], ['light']]);
  });
}

function describeVisibility(unit: INavigationBarCopy, mount: IMountHook): void {
  it('holds null until the native module answers', () => {
    const { first } = mount(() => unit.useVisibility());

    expect(first).toBeNull();
  });

  it('holds what the native module answers', async () => {
    native.getVisibilityAsync.mockResolvedValueOnce('hidden');

    const hook = mount(() => unit.useVisibility());

    await vi.waitFor(() => expect(hook.read()).toBe('hidden'));
  });

  it('follows the visibility change event', async () => {
    const hook = mount(() => unit.useVisibility());
    await vi.waitFor(() => expect(hook.read()).toBe('visible'));

    lastListener()({ visibility: 'hidden' });

    await vi.waitFor(() => expect(hook.read()).toBe('hidden'));
  });

  it('removes its listener on unmount', async () => {
    const hook = mount(() => unit.useVisibility());
    await vi.waitFor(() => expect(native.addListener).toHaveBeenCalled());

    hook.unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });

  it('ignores an answer that lands after unmount', async () => {
    let answer: (visibility: IVisibility) => void = () => undefined;
    native.getVisibilityAsync.mockImplementationOnce(
      () =>
        new Promise<IVisibility>(resolve => {
          answer = resolve;
        }),
    );
    const hook = mount(() => unit.useVisibility());

    hook.unmount();
    answer('hidden');
    await macrotask();

    expect(hook.read()).toBeNull();
  });
}

type ISpy = { mock: { calls: unknown[][] } };

const firstArguments = (spy: ISpy): unknown[] =>
  spy.mock.calls.map(([each]) => each);
const styles = (): unknown[] => firstArguments(native.setStyle);
const hiddens = (): unknown[] => firstArguments(native.setHidden);

// The stack the bars share lives at module level, so each case ends with its bars unmounted and
// starts after what that sent the native module has landed
function describeStack(
  unit: INavigationBarCopy,
  mountComponent: IMountComponent,
): void {
  const mountBar = (props: Record<string, unknown>) =>
    mountComponent(unit.NavigationBar, props);

  beforeEach(async () => {
    await macrotask();
    await macrotask();
    vi.clearAllMocks();
  });

  it('sends its props to the native module once mounted', async () => {
    mountBar({ style: 'dark', hidden: true });

    await vi.waitFor(() => {
      expect(styles()).toEqual(['dark']);
      expect(hiddens()).toEqual([true]);
    });
  });

  // `setStyle` rewrites the defaults an empty stack falls back to, so there is nothing to put back
  it('leaves the native module as it is when the last bar unmounts', async () => {
    const bar = mountBar({ style: 'light', hidden: false });
    await vi.waitFor(() => expect(styles()).toEqual(['light']));
    vi.clearAllMocks();

    bar.unmount();
    await macrotask();
    await macrotask();

    expect(styles()).toEqual([]);
    expect(hiddens()).toEqual([]);
  });

  it('sends the props it is given later', async () => {
    const bar = mountBar({ style: 'dark' });
    await vi.waitFor(() => expect(styles()).toEqual(['dark']));

    bar.setProps({ style: 'light' });

    await vi.waitFor(() => expect(styles()).toEqual(['dark', 'light']));
  });

  it('lets the bar mounted last decide, and hands over when it unmounts', async () => {
    mountBar({ style: 'dark' });
    await vi.waitFor(() => expect(styles()).toEqual(['dark']));
    const top = mountBar({ style: 'light' });
    await vi.waitFor(() => expect(styles()).toEqual(['dark', 'light']));

    top.unmount();

    await vi.waitFor(() => expect(styles()).toEqual(['dark', 'light', 'dark']));
  });

  it('takes the prop a bar lacks from the bar beneath it', async () => {
    mountBar({ style: 'light', hidden: true });
    await vi.waitFor(() => expect(hiddens()).toEqual([true]));

    mountBar({ hidden: false });

    await vi.waitFor(() => expect(hiddens()).toEqual([true, false]));
    expect(styles()).toEqual(['light']);
  });
}

export function describeNavigationBar(
  mount: IMountHook,
  unit: INavigationBarCopy,
  mountComponent: IMountComponent,
): void {
  // Before, not after: the screen takes a case's mount down only once the case is over
  beforeEach(() => vi.clearAllMocks());

  describe('navigation bar calls, as upstream makes them', () => {
    describeCalls(unit);
  });

  describe('useVisibility, as upstream holds it', () => {
    describeVisibility(unit, mount);
  });

  describe('NavigationBar, as upstream stacks it', () => {
    describeStack(unit, mountComponent);
  });
}
