// A render prop returning an element stays a function prop, and the markup draws what it returns
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The shape of a web view's loading and error overlay
const SOURCE = [
  "import type { ReactElement } from 'react';",
  "import { View } from 'react-native';",
  'const defaultRenderLoading = () => <View testID="default-loading" />;',
  'type IProps = { renderLoading?: () => ReactElement; isLoading: boolean };',
  'export function Overlay({ renderLoading, isLoading }: IProps) {',
  '  let otherView = null;',
  '  if (isLoading) {',
  '    otherView = (renderLoading || defaultRenderLoading)();',
  '  }',
  '  return <View>{otherView}</View>;',
  '}',
].join('\n');

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('a render prop drawn in a %s port', target => {
  it('is ported and passes tsc', () => {
    const ported = portSource(
      `render-prop-${target}`,
      { 'index.tsx': SOURCE },
      target,
    );

    expect(statusOf(ported, 'Overlay')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const ROOT_TAG = 90_776;
const run = portSource(
  'render-prop-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueSfc,
);
const port: { Overlay: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();
const has = (testID: string): boolean =>
  fabric.find(node => node.props.testID === testID) !== undefined;

describe('a render prop drawn, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws what the caller returns while loading, and the default without one', async () => {
    const isLoading = ref(false);
    const custom = (): VNode => h('view', { testID: 'custom-loading' });
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(port.Overlay, {
            renderLoading: custom,
            isLoading: isLoading.value,
          }),
      }),
    );
    await nextTick();

    expect(has('custom-loading')).toBe(false);

    isLoading.value = true;
    await nextTick();

    expect([has('custom-loading'), has('default-loading')]).toEqual([
      true,
      false,
    ]);
  });

  it('draws the default overlay when the caller gives no render prop', async () => {
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Overlay, { isLoading: true }) }),
    );
    await nextTick();

    expect(has('default-loading')).toBe(true);
  });
});
