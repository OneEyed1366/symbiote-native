// A kept class hierarchy in Solid reads its live props, with one instance for the component
import { createComponent, createSignal } from 'solid-js';
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { createElement, spread } from '@symbiote-native/solid/renderer';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { HIERARCHY } from '../port/class-hierarchy.fixture';
import type {
  IFrameHandle,
  IKeptHandle,
  ITickerHandle,
} from '../port/class-hierarchy.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

type IProps = {
  testID: string;
  name?: string;
  onPress: () => string;
  onDraw: () => void;
  ref: (handle: IKeptHandle) => void;
};

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const fabric = installRecordingFabric();
const ported = portSource('kept-solid-run', HIERARCHY, PORT_TARGET.solid);
type IHaloProps = {
  testID: string;
  children: unknown;
  ref: (handle: IKeptHandle) => void;
};

const port: {
  Circle: (props: IProps) => JSX.Element;
  Halo: (props: IHaloProps) => JSX.Element;
  Wrap: (props: Omit<IHaloProps, 'ref'>) => JSX.Element;
  Ticker: (props: {
    testID: string;
    ref: (handle: ITickerHandle) => void;
  }) => JSX.Element;
  Frame: (
    props: Omit<IHaloProps, 'ref'> & { label: string; ref: unknown },
  ) => JSX.Element;
  Pair: (props: { testID: string }) => JSX.Element;
  Loader: (props: {
    testID: string;
    source: string;
    onLoad: (source: string) => void;
    onGone: () => void;
  }) => JSX.Element;
} = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

const ROOT_TAG = 90_771;
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const drawn = (label: string) =>
  fabric.find(
    node =>
      node.props.testID === 'kept-solid' &&
      node.props.accessibilityLabel === label,
  );
const viewOf = (testID: string) => {
  const node = createElement('view');
  spread(node, () => ({ testID }), true);
  return node;
};
const parentOf = (testID: string) => {
  const child = fabric.find(node => node.props.testID === testID);
  return child && fabric.parentOf(child.handle);
};

describe('a kept class hierarchy in solid at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('paints the defaults, follows the props, and keeps one instance that holds the node', async () => {
    const [name, setName] = createSignal<string>();
    const onPress = () => 'pressed';
    const onDraw = vi.fn();
    const makeChild = vi.fn(() => viewOf('kept-inner'));
    const handles: IKeptHandle[] = [];
    mount(ROOT_TAG, () =>
      createComponent(port.Circle, {
        testID: 'kept-solid',
        ref: handle => handles.push(handle),
        get name() {
          return name();
        },
        onPress,
        onDraw,
        // As compiled JSX does it: each read of the getter builds the child again
        get children() {
          return makeChild();
        },
      }),
    );
    await tick();

    expect(drawn('none:0')?.props.nativeID).toBe('kept');
    expect(handles[0]?.root).toBeTruthy();
    expect(handles[0]?.press()).toBe(onPress);
    // One `render` a change, as in React: an upstream `render` may warn or compute
    expect(onDraw).toHaveBeenCalledTimes(1);

    setName('round');
    await tick();

    expect(parentOf('kept-inner')).toBe(drawn('round:0')?.handle);
    expect(makeChild).toHaveBeenCalledTimes(1);
    expect(onDraw).toHaveBeenCalledTimes(2);
    expect(handles).toHaveLength(1);
  });

  // As `Polygon` over `Path`: the children go on with `{...this.props}`, the `ref` is an instance
  it('draws another kept component, with its children and its instance', async () => {
    const handles: IKeptHandle[] = [];
    mount(ROOT_TAG, () =>
      createComponent(port.Halo, {
        testID: 'kept-halo',
        ref: handle => handles.push(handle),
        get children() {
          return viewOf('kept-halo-inner');
        },
      }),
    );
    await tick();

    const halo = fabric.find(node => node.props.testID === 'kept-halo');
    expect(halo?.viewName).toBe('KeptCircle');
    expect(parentOf('kept-halo-inner')).toBe(halo?.handle);
    expect(handles[0]?.root).toHaveProperty('refMethod');
  });

  it('hands the children written under another kept component on to it', async () => {
    mount(ROOT_TAG, () =>
      createComponent(port.Wrap, {
        testID: 'kept-wrap',
        get children() {
          return viewOf('kept-wrap-inner');
        },
      }),
    );
    await tick();

    const wrap = fabric.find(node => node.props.testID === 'kept-wrap');
    expect(parentOf('kept-wrap-inner')).toBe(wrap?.handle);
  });

  it('draws markup under the root, and keeps a nested instance across an update', async () => {
    const handles: IFrameHandle[] = [];
    const [label, setLabel] = createSignal('first');
    mount(ROOT_TAG, () =>
      createComponent(port.Frame, {
        testID: 'frame',
        get label() {
          return label();
        },
        ref: (handle: IFrameHandle) => handles.push(handle),
        get children() {
          return viewOf('frame-child');
        },
      }),
    );
    await tick();

    const frame = fabric.find(node => node.props.testID === 'frame');
    expect(parentOf('frame-ticker')).toBe(frame?.handle);
    const body = fabric.find(node => node.props.testID === 'frame-body');
    expect(parentOf('frame-child')).toBe(body?.handle);

    handles[0]?.ticker?.tick();
    await tick();
    setLabel('second');
    await tick();

    const ticker = fabric.find(node => node.props.testID === 'frame-ticker');
    expect(ticker?.props.accessibilityLabel).toBe('1');
  });

  it('keeps a state, and tells the class of its mount, its updates and its end', async () => {
    const [source, setSource] = createSignal('a');
    const onLoad = vi.fn();
    const onGone = vi.fn();
    mount(ROOT_TAG, () =>
      createComponent(port.Loader, {
        testID: 'loader',
        get source() {
          return source();
        },
        onLoad,
        onGone,
      }),
    );
    await tick();

    const shown = (value: string) =>
      fabric.find(
        node =>
          node.props.testID === 'loader' &&
          node.props.accessibilityLabel === value,
      );
    expect(shown('loaded-a')).toBeDefined();

    setSource('b');
    await tick();
    expect(shown('loaded-b')).toBeDefined();
    expect(onLoad.mock.calls).toEqual([['a'], ['b']]);
    expect(onGone).not.toHaveBeenCalled();

    unmount(ROOT_TAG);
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('puts what a fragment holds straight under the parent', async () => {
    mount(ROOT_TAG, () =>
      createComponent(port.Frame, {
        testID: 'pair-frame',
        label: '',
        ref: undefined,
        get children() {
          return createComponent(port.Pair, { testID: 'pair' });
        },
      }),
    );
    await tick();

    const host = fabric.find(node => node.props.testID === 'pair-frame-body');
    expect(parentOf('pair-first')).toBe(host?.handle);
    expect(parentOf('pair-second')).toBe(host?.handle);
  });

  // A field is not reactive, so only `forceUpdate` shows the change
  it('draws again when the class asks it to', async () => {
    const handles: ITickerHandle[] = [];
    mount(ROOT_TAG, () =>
      createComponent(port.Ticker, {
        testID: 'kept-ticker',
        ref: (handle: ITickerHandle) => handles.push(handle),
      }),
    );
    await tick();

    handles[0]?.tick();
    await tick();

    const ticker = fabric.find(node => node.props.testID === 'kept-ticker');
    expect(ticker?.props.accessibilityLabel).toBe('1');
  });
});
