import { join } from 'node:path';
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = [
  "import * as React from 'react';",
  "import NativeBox from './BoxNativeComponent';",
  'type IBoxHandle = { native: object; mark: () => void };',
  'export const Box = React.forwardRef<IBoxHandle | null>((_props, ref) => {',
  '  const nativeRef = React.useRef<React.ComponentRef<typeof NativeBox>>(null);',
  '  React.useImperativeHandle(ref, () => {',
  '    const node = nativeRef.current;',
  '    if (!node) return null;',
  '    return Object.assign(node, {',
  '      native: node,',
  "      mark: () => node.setNativeProps({ nativeID: 'marked' }),",
  '    });',
  '  }, []);',
  '  return <NativeBox testID="native" ref={nativeRef} />;',
  '});',
].join('\n');
const spec = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'export interface NativeProps { testID?: string }',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

type IHandle = {
  native: object;
  $el: object;
  mark(): void;
  measure: unknown;
  setNativeProps(props: { accessibilityLabel: string }): void;
};

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'exposes the computed handle for the mounted native node in %s',
  async target => {
    const ported = portSource(
      `vue-native-handle-${target}`,
      {
        'index.tsx': source,
        'BoxNativeComponent.ts': spec,
      },
      target,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const nativeSpec = join(ported.outDir, 'BoxNativeComponent.ts');
    vi.doMock(nativeSpec, () => ({ default: 'RNCBox' }));
    const port: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, entry)
    );
    vi.doUnmock(nativeSpec);
    const live = createLiveTree(installRecordingFabric());
    const rootTag = 90_808;
    const ref = shallowRef<IHandle | null>(null);

    mount(rootTag, defineComponent({ render: () => h(port.Box, { ref }) }));
    try {
      await nextTick();
      const handle = ref.value;
      expect(handle?.native).toBe(handle?.$el);
      expect(typeof handle?.measure).toBe('function');
      handle?.mark();
      const setNativeProps = handle?.setNativeProps;
      setNativeProps?.({ accessibilityLabel: 'changed' });
      await nextTick();
      const node = live.findLive(
        live.appRoot(),
        each => each.props.testID === 'native',
      );
      expect(node?.props.nativeID).toBe('marked');
      expect(node?.props.accessibilityLabel).toBe('changed');
    } finally {
      unmount(rootTag);
    }
    expect(ref.value).toBeNull();
  },
);
