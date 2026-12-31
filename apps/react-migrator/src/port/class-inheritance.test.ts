// A class over a class of the package stays a class, and hands its instance out as upstream does
import { existsSync } from 'node:fs';
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { HIERARCHY, REFUSED_HIERARCHY } from './class-hierarchy.fixture';
import type {
  IFrameHandle,
  IKeptHandle,
  ITickerHandle,
} from './class-hierarchy.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'an element over a base of the package, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(`kept-${target}`, HIERARCHY, target);

      expect(statusOf(ported, 'Circle')).toBe('ported');
      expect(statusOf(ported, 'Shape')).toBe('ported');
      expect(statusOf(ported, 'Dot')).toBe('ported');
      expect(statusOf(ported, 'Ring')).toBe('ported');
      expect(statusOf(ported, 'Halo')).toBe('ported');
      expect(statusOf(ported, 'Loader')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('leaves nothing behind of a class it refuses', () => {
      const ported = portSource(
        `kept-refused-${target}`,
        REFUSED_HIERARCHY,
        target,
      );

      expect(statusOf(ported, 'Counted')).toBe('React API React has no rule');
      // The class was all the file held, so no file at all, not a component of a class that is gone
      expect(existsSync(`${ported.outDir}/Counted.ts`)).toBe(false);
    });
  },
);

const run = portSource('kept-run', HIERARCHY, PORT_TARGET.vueSfc);
type IName =
  | 'Circle'
  | 'Speck'
  | 'Ring'
  | 'Halo'
  | 'Wrap'
  | 'Ticker'
  | 'Frame'
  | 'Pair'
  | 'Loader';
type IPort = Record<IName, Component>;
const port: IPort = await import(/* @vite-ignore */ `${run.outDir}/index.ts`);
const fabric = installRecordingFabric();

const ROOT_TAG = 90_770;
const drawn = (label: string) =>
  fabric.find(
    node =>
      node.props.testID === 'kept-circle' &&
      node.props.accessibilityLabel === label,
  );

const isParentOf = (parentID: string, childID: string): boolean => {
  const parent = fabric.find(node => node.props.testID === parentID);
  const child = fabric.find(node => node.props.testID === childID);
  return (
    parent !== undefined &&
    child !== undefined &&
    fabric.parentOf(child.handle) === parent.handle
  );
};

describe('a kept class hierarchy at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  // As `Polygon` over `Path`: the children go on with `{...this.props}`, the `ref` is an instance
  it('draws another kept component, with its children and its instance', async () => {
    const handle = ref<IKeptHandle>();
    const render = () =>
      h(
        port.Halo,
        { ref: handle, testID: 'kept-halo' },
        { default: () => h('view', { testID: 'kept-halo-inner' }) },
      );
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(
      fabric.find(node => node.props.testID === 'kept-halo')?.viewName,
    ).toBe('KeptCircle');
    expect(isParentOf('kept-halo', 'kept-halo-inner')).toBe(true);
    expect(handle.value?.root).toHaveProperty('refMethod');
  });

  it('hands the children written under another kept component on to it', async () => {
    const render = () =>
      h(
        port.Wrap,
        { testID: 'kept-wrap' },
        { default: () => h('view', { testID: 'kept-wrap-inner' }) },
      );
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(isParentOf('kept-wrap', 'kept-wrap-inner')).toBe(true);
  });

  // A field is not reactive, so only `forceUpdate` shows the change
  it('draws again when the class asks it to', async () => {
    const handle = ref<ITickerHandle>();
    const render = () => h(port.Ticker, { ref: handle, testID: 'kept-ticker' });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    handle.value?.tick();
    await nextTick();

    const ticker = fabric.find(node => node.props.testID === 'kept-ticker');
    expect(ticker?.props.accessibilityLabel).toBe('1');
  });

  it('draws markup under the root, and keeps a nested instance across an update', async () => {
    const handle = ref<IFrameHandle>();
    const label = ref('first');
    const render = () =>
      h(
        port.Frame,
        { ref: handle, testID: 'frame', label: label.value },
        { default: () => h('view', { testID: 'frame-child' }) },
      );
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(isParentOf('frame', 'frame-ticker')).toBe(true);
    expect(isParentOf('frame-body', 'frame-child')).toBe(true);

    handle.value?.ticker?.tick();
    await nextTick();
    label.value = 'second';
    await nextTick();

    const frame = fabric.find(node => node.props.testID === 'frame');
    const ticker = fabric.find(node => node.props.testID === 'frame-ticker');
    expect(frame?.props.accessibilityLabel).toBe('second');
    expect(ticker?.props.accessibilityLabel).toBe('1');
  });

  it('keeps a state, and tells the class of its mount, its updates and its end', async () => {
    const source = ref('a');
    const label = ref('first');
    const onLoad = vi.fn();
    const onGone = vi.fn();
    const render = () =>
      h(port.Loader, {
        testID: 'loader',
        source: source.value,
        title: label.value,
        onLoad,
        onGone,
      });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    await nextTick();

    const shown = (value: string) =>
      fabric.find(
        node =>
          node.props.testID === 'loader' &&
          node.props.accessibilityLabel === value,
      );
    expect(shown('loaded-a')).toBeDefined();

    // An update that leaves the source loads nothing again
    label.value = 'second';
    await nextTick();
    expect(onLoad.mock.calls).toEqual([['a']]);

    source.value = 'b';
    await nextTick();
    await nextTick();
    expect(shown('loaded-b')).toBeDefined();
    expect(onLoad.mock.calls).toEqual([['a'], ['b']]);
    expect(onGone).not.toHaveBeenCalled();

    unmount(ROOT_TAG);
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('puts what a fragment holds straight under the parent', async () => {
    const render = () =>
      h('view', { testID: 'pair-host' }, [h(port.Pair, { testID: 'pair' })]);
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(isParentOf('pair-host', 'pair-first')).toBe(true);
    expect(isParentOf('pair-host', 'pair-second')).toBe(true);
  });

  it('draws an heir of a drawn class, by its own render or by the one it inherits', async () => {
    const render = () =>
      h('view', null, [
        h(port.Speck, { testID: 'kept-speck' }),
        h(port.Ring, { testID: 'kept-ring', label: 'own' }),
      ]);
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(
      fabric.find(node => node.props.testID === 'kept-speck')?.viewName,
    ).toBe('KeptCircle');
    const ring = fabric.find(node => node.props.testID === 'kept-ring');
    expect(ring?.props.accessibilityLabel).toBe('own');
  });

  it('paints the defaults, follows the props, and keeps one instance that holds the node', async () => {
    const handle = ref<IKeptHandle>();
    const name = ref<string>();
    const onPress = () => 'pressed';
    const render = () =>
      h(
        port.Circle,
        { ref: handle, testID: 'kept-circle', name: name.value, onPress },
        { default: () => h('view', { testID: 'kept-inner' }) },
      );
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    const first = handle.value;

    expect(drawn('none:0')?.props.nativeID).toBe('kept');
    expect(first?.root).toBeTruthy();
    expect(first?.press()).toBe(onPress);

    name.value = 'round';
    await nextTick();

    const inner = fabric.find(node => node.props.testID === 'kept-inner');
    expect(inner && fabric.parentOf(inner.handle)).toBe(
      drawn('round:0')?.handle,
    );
    expect(handle.value).toBe(first);
  });
});
