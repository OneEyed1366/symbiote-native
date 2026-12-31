import '../slow-compile.fixture';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('passes the scroll gesture to the supplied refresh control', async () => {
  const port = portSource(
    'svelte-refresh-control-clone',
    {
      'index.tsx': `
      import * as React from 'react';
      import { ScrollView, FlatList, RefreshControl, type ScrollViewProps, type FlatListProps } from 'react-native';
      import createNativeWrapper from './wrapper';
      export function Refresh({ block, onBlock }: any) {
        React.useEffect(() => { onBlock(block); }, [block]);
        return <RefreshControl refreshing={false} />;
      }
      export function WrappedScroll({ refreshControl, gesture, ...rest }: ScrollViewProps & { gesture: { handlerTag: number } }) {
        return <ScrollView {...rest} refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: gesture }) : undefined} />;
      }
      export function App({ gesture, onBlock }: any) {
        return <WrappedScroll gesture={gesture} refreshControl={<Refresh onBlock={onBlock} />} />;
      }
      const GHScrollView = createNativeWrapper<ScrollViewProps>(ScrollView);
      export function GestureScroll({ refreshControl, gesture }: ScrollViewProps & { gesture: { handlerTag: number } }) {
        return <GHScrollView refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: gesture }) : undefined} />;
      }
      export function GestureApp({ gesture, onBlock }: any) {
        return <GestureScroll gesture={gesture} refreshControl={<Refresh onBlock={onBlock} />} />;
      }
      export function GestureList({ refreshControl, gesture, ...rest }: FlatListProps<string> & { gesture: { handlerTag: number } }) {
        return <FlatList {...rest} refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: gesture }) : undefined} />;
      }
      export function ListApp({ gesture, onBlock }: any) {
        return <GestureList {...{ data: [], renderItem: () => null }} gesture={gesture} refreshControl={<Refresh onBlock={onBlock} />} />;
      }
      export function Direct({ onBlock }: any) {
        return <ScrollView refreshControl={<Refresh onBlock={onBlock} />} />;
      }
    `,
      'frame.tsx': `import { View } from 'react-native'; import type { ReactNode } from 'react';
        export function Frame({ children }: { children?: ReactNode }) { return <View>{children}</View>; }`,
      'wrapper.tsx': `
        import React from 'react';
        import { Frame } from './frame';
        export default function createNativeWrapper<TProps extends object>(Component: React.ComponentType<TProps>) {
          const Wrapped = (props: TProps) => <Frame><Component {...props} /></Frame>;
          Wrapped.displayName = typeof Component === 'string' ? Component : 'Wrapped';
          return Wrapped;
        }
      `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'App')).toBe('ported');
  expect(statusOf(port, 'WrappedScroll')).toBe('ported');
  expect(statusOf(port, 'Direct')).toBe('ported');
  expect(statusOf(port, 'GestureApp')).toBe('ported');
  expect(statusOf(port, 'GestureScroll')).toBe('ported');
  expect(statusOf(port, 'GestureList')).toBe('ported');
  expect(statusOf(port, 'ListApp')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const source = `<script>
    import App from './App.svelte';
    let { onBlock, expose } = $props();
    let gesture = $state({ handlerTag: 19 });
    expose(next => { gesture = next; });
  </script>
  <App {gesture} {onBlock} />`;
  const host = join(port.outDir, 'refresh-host.mjs');
  writeFileSync(
    host,
    compile(source, { filename: 'refresh-host.svelte', generate: 'client' }).js
      .code,
  );
  const { default: Host } = await import(/* @vite-ignore */ host);
  const fabric = installRecordingFabric();
  const onBlock = vi.fn();
  const root = 91_327;
  let update: ((gesture: { handlerTag: number }) => void) | undefined;
  mount(root, Host, {
    onBlock,
    expose: (next: typeof update) => {
      update = next;
    },
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenLastCalledWith({ handlerTag: 19 });
    expect(
      fabric.find(node => node.viewName === 'PullToRefreshView'),
    ).toBeDefined();
    update?.({ handlerTag: 20 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenLastCalledWith({ handlerTag: 20 });
  } finally {
    unmount(root);
  }
  onBlock.mockClear();
  const { GestureApp } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.ts')
  );
  mount(root, GestureApp, { onBlock, gesture: { handlerTag: 42 } });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenCalledWith({ handlerTag: 42 });
  } finally {
    unmount(root);
  }
  onBlock.mockClear();
  const { ListApp } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.ts')
  );
  mount(root, ListApp, { onBlock, gesture: { handlerTag: 55 } });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenCalledWith({ handlerTag: 55 });
  } finally {
    unmount(root);
  }
  onBlock.mockClear();
  const { Direct } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.ts')
  );
  mount(root, Direct, { onBlock });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenCalledWith(undefined);
  } finally {
    unmount(root);
  }
});

it('renders an ordinary refresh snippet passed to a ported FlatList wrapper', async () => {
  const port = portSource(
    'svelte-refresh-snippet',
    {
      'index.tsx': `
      import React from 'react';
      import { FlatList, type FlatListProps } from 'react-native';
      export function Rows({ refreshControl, ...rest }: FlatListProps<string>) {
        return <FlatList {...rest} refreshControl={refreshControl ? React.cloneElement(refreshControl, {}) : undefined} />;
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'Rows')).toBe('ported');
  writeFileSync(
    join(port.outDir, 'consumer.ts'),
    `
    import type { Snippet, ComponentProps } from 'svelte';
    import Rows from './Rows.svelte';
    declare const snippet: Snippet;
    export const props: ComponentProps<typeof Rows> = { data: [], refreshControl: snippet };
  `,
  );
  expect(
    typecheckPort(
      port.outDir,
      PORT_TARGET.svelte,
      {},
      { entry: 'consumer.ts' },
    ),
  ).toEqual([]);
  const source = `<script>import Rows from './Rows.svelte';</script>
    {#snippet refresh()}<refresh-control p={{ refreshing: false, testID: 'explicit-refresh' }} />{/snippet}
    <Rows data={[]} refreshControl={refresh} />`;
  const host = join(port.outDir, 'snippet-host.mjs');
  writeFileSync(
    host,
    compile(source, { filename: 'snippet-host.svelte', generate: 'client' }).js
      .code,
  );
  const { default: Host } = await import(/* @vite-ignore */ host);
  const fabric = installRecordingFabric();
  const root = 91_328;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(
      fabric.find(node => node.props.testID === 'explicit-refresh'),
    ).toBeDefined();
  } finally {
    unmount(root);
  }
});

it('passes the gesture to the refresh element rendered by a ported FlatList', async () => {
  const port = portSource(
    'svelte-list-refresh-gesture',
    {
      'index.tsx': `
      import React from 'react';
      import { FlatList, RefreshControl, type FlatListProps } from 'react-native';
      export function Refresh({ block, onBlock }: any) {
        React.useEffect(() => { onBlock(block); }, [block]);
        return <RefreshControl refreshing={false} />;
      }
      export function Rows({ refreshControl, gesture, ...rest }: FlatListProps<string> & { gesture: { handlerTag: number } }) {
        return <FlatList {...rest} refreshControl={refreshControl ? React.cloneElement(refreshControl, gesture ? { block: gesture } : {}) : undefined} />;
      }
      export function App({ onBlock }: any) {
        return <Rows {...{ data: [], renderItem: () => null }} gesture={{ handlerTag: 55 }} refreshControl={<Refresh onBlock={onBlock} />} />;
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const { App } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.ts')
  );
  installRecordingFabric();
  const onBlock = vi.fn();
  const root = 91_329;
  mount(root, App, { onBlock });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onBlock).toHaveBeenCalledWith({ handlerTag: 55 });
  } finally {
    unmount(root);
  }
});
