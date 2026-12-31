import '../slow-compile.fixture';
import { expect, it, vi } from 'vitest';
import { createAttachmentKey } from 'svelte/attachments';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { animatedHostFiles } from '../port/animated-host-ref.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import { typecheckPort } from '../oracle/typecheck';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (name: string) => name,
}));

it('renders an exported native alias through an animated component value', async () => {
  const port = portSource(
    'svelte-animated-native-alias',
    {
      'Native.ts': `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      import type { ViewProps } from 'react-native';
      export interface NativeProps extends ViewProps { label?: string }
      export default codegenNativeComponent<NativeProps>('RNGestureHandlerButton');`,
      'Host.ts': `import Native from './Native'; const Host = Native; export default Host;`,
      'index.tsx': `
      import type React from 'react';
      import { Animated, Text } from 'react-native';
      import Host from './Host';
      import type { NativeProps } from './Native';
      export const AnimatedHost: React.ComponentType<NativeProps> = Animated.createAnimatedComponent(Host);
      export function App({ label }: { label: string }) {
        return <AnimatedHost testID="alias" label={label}><Text>child</Text></AnimatedHost>;
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'App')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const fabric = installRecordingFabric();
  const tree = createLiveTree(fabric);
  const { App, AnimatedHost } = await import(
    /* @vite-ignore */ `${port.outDir}/index.ts`
  );
  const root = 90_980;
  try {
    mount(root, App, { label: 'hello' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(
      fabric.find(each => each.props.testID === 'alias')?.props.label,
    ).toBe('hello');
    expect(
      tree.findLive(tree.appRoot(), each => each.viewName === 'RCTRawText')
        ?.props.text,
    ).toBe('child');
  } finally {
    unmount(root);
  }
  let attached: unknown = null;
  mount(root, AnimatedHost, {
    testID: 'alias-ref',
    [createAttachmentKey()]: (node: unknown) => {
      attached = node;
      return () => {
        attached = null;
      };
    },
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const node = fabric.find(each => each.props.testID === 'alias-ref');
    expect(node).toBeDefined();
    expect(attached).toBe(node?.handle);
  } finally {
    unmount(root);
  }
  expect(attached).toBeNull();
});

it('keeps the animated native view in the registered box until disposal', async () => {
  const port = portSource(
    'svelte-animated-host',
    animatedHostFiles,
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'Owner')).toBe('ported');
  const fabric = installRecordingFabric();
  const { Owner } = await import(/* @vite-ignore */ `${port.outDir}/index.ts`);
  let box: { current: unknown } = { current: null };
  const register = (next: typeof box) => {
    box = next;
  };
  const root = 90_979;
  try {
    mount(root, Owner, { register });
    await new Promise(resolve => setTimeout(resolve, 0));
    const node = fabric.find(each => each.props.testID === 'wrapped');
    expect(node).toBeDefined();
    expect(box.current).toBe(node?.handle);
  } finally {
    unmount(root);
  }
  expect(box.current).toBeNull();
});
