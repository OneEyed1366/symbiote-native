import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IHandle = { native: object; getNative(): object; mark(): void };',
  'export const Box = React.forwardRef<IHandle>((_props, ref) => {',
  '  const nativeRef = React.useRef<View>(null);',
  '  React.useImperativeHandle(ref, () => {',
  '    const node = nativeRef.current;',
  '    if (node === null) return null;',
  '    return Object.assign(node, {',
  '      native: node,',
  '      getNative: () => node,',
  "      mark: () => node.setNativeProps({ nativeID: 'marked' }),",
  '    });',
  '  }, []);',
  '  return <View testID="native" ref={nativeRef} />;',
  '});',
  'export type Box = IHandle;',
  'export function App() {',
  '  const handle = React.useRef<Box>(null);',
  '  function onLayout() {',
  '    const current = handle.current;',
  '    if (current?.native === current?.getNative()) current?.mark();',
  '  }',
  '  return <View testID="trigger" onLayout={onLayout}><Box ref={handle} /></View>;',
  '}',
].join('\n');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

it('reads a computed native handle through the parent component ref', async () => {
  const ported = portSource(
    'svelte-native-handle',
    { 'index.tsx': source },
    PORT_TARGET.svelte,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  const { App } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const rootTag = 90_873;
  mount(rootTag, App);
  try {
    await tick();
    const trigger = fabric.find(node => node.props.testID === 'trigger');
    fabric.fireEvent(Object(trigger?.instanceHandle), 'topLayout', {});
    await tick();
    const native = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'native',
    );
    expect(native?.props.nativeID).toBe('marked');
  } finally {
    unmount(rootTag);
  }
});
