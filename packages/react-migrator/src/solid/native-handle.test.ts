import { join } from 'node:path';
import { createComponent, createSignal } from 'solid-js';
import type { JSX } from 'solid-js';
import { expect, it } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IBoxHandle = { native: object; mark: () => void };',
  'export const Box = React.forwardRef<IBoxHandle | null>((_props, ref) => {',
  '  const nativeRef = React.useRef<View>(null);',
  '  React.useImperativeHandle(ref, () => {',
  '    const node = nativeRef.current;',
  '    if (!node) return null;',
  '    return Object.assign(node, {',
  '      native: node,',
  "      mark: () => node.setNativeProps({ testID: 'marked' }),",
  '    });',
  '  }, []);',
  '  return <View ref={nativeRef} nativeID="native" />;',
  '});',
].join('\n');

type IHandle = ISymbioteNode & { native: ISymbioteNode; mark: () => void };

it('hands out the attached native node with its computed handle methods', async () => {
  const ported = portSource(
    'solid-native-handle',
    { 'index.tsx': source },
    PORT_TARGET.solid,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  const port: {
    Box: (props: { ref: (handle: IHandle | null) => void }) => JSX.Element;
  } = await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const rootTag = 90_793;
  const refs: (IHandle | null)[] = [];
  const nextRefs: (IHandle | null)[] = [];
  const [usesNextRef, setUsesNextRef] = createSignal(false);
  const firstRef = (handle: IHandle | null) => refs.push(handle);
  const nextRef = (handle: IHandle | null) => nextRefs.push(handle);
  try {
    mount(rootTag, () =>
      createComponent(port.Box, {
        get ref() {
          return usesNextRef() ? nextRef : firstRef;
        },
      }),
    );
    await new Promise(resolve => setTimeout(resolve, 0));
    const [handle] = refs;
    expect(handle?.native).toBe(handle);
    handle?.mark();
    await new Promise(resolve => setTimeout(resolve, 0));
    const node = live.findLive(
      live.appRoot(),
      each => each.props.testID === 'marked',
    );
    expect(node?.props.nativeID).toBe('native');

    setUsesNextRef(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(refs.at(-1)).toBeNull();
    expect(nextRefs[0]).toBe(handle);
  } finally {
    unmount(rootTag);
  }
  expect(nextRefs.at(-1)).toBeNull();
});
