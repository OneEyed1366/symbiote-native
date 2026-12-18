// A Vue TSX port draws the host views of every JSX, not only of what the component returns
import { h, nextTick, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import { View } from 'react-native';",
  'export const Helper = () => {',
  '  function renderIt() {',
  '    return <View testID="tsx-helper" />;',
  '  }',
  '  return <View>{renderIt()}</View>;',
  '};',
].join('\n');

const FORWARDED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const Fwd = React.forwardRef<View, {}>((_props, ref) => {',
  '  function renderIt() {',
  '    return <View testID="inner" ref={ref} />;',
  '  }',
  '  return <View>{renderIt()}</View>;',
  '});',
].join('\n');

const BOXED = [
  "import { useRef } from 'react';",
  "import { View } from 'react-native';",
  'export const Boxed = () => {',
  '  const box = useRef<View>(null);',
  '  function renderIt() {',
  '    return <View ref={box} />;',
  '  }',
  '  return <View onLayout={() => box.current?.measure(() => {})}>{renderIt()}</View>;',
  '};',
].join('\n');

describe('a ref in the markup of a helper', () => {
  it('hands the parent the node where it is the forwarded one', async () => {
    const forwarded = portSource(
      'script-ref/vue-tsx',
      { 'index.tsx': FORWARDED },
      PORT_TARGET.vueTsx,
    );
    const port: { Fwd: Component } = await import(
      /* @vite-ignore */ join(forwarded.outDir, 'index.tsx')
    );
    const instance = shallowRef<
      (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
    >(null);
    fabric.reset();

    mount(ROOT_TAG, { render: (): VNode => h(port.Fwd, { ref: instance }) });
    await nextTick();
    instance.value?.setNativeProps({ nativeID: 'taken' });
    await nextTick();
    const live = createLiveTree(fabric);
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.nativeID === 'taken',
    );
    unmount(ROOT_TAG);

    expect(marked.map(node => node.props.testID)).toEqual(['inner']);
  });

  it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid])(
    'types its box as the node, %s',
    target => {
      const boxed = portSource(
        `script-box-${target}`,
        { 'index.tsx': BOXED },
        target,
      );

      expect(typecheckPort(boxed.outDir, target)).toEqual([]);
    },
  );
});

const ROOT_TAG = 90_732;
const fabric = installRecordingFabric();
// The Vue JSX transform of the test run keys on a `vue-tsx` folder in the path
const ported = portSource(
  'script-markup/vue-tsx',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueTsx,
);

describe('markup of a helper in a Vue TSX port, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the host view', async () => {
    const port: { Helper: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );
    mount(ROOT_TAG, port.Helper);
    await nextTick();

    expect(
      fabric.find(node => node.props.testID === 'tsx-helper'),
    ).toBeDefined();
  });
});
