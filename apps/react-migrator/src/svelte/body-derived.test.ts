// A Svelte port runs its script once, so what React derives each render has to follow by itself
import '../slow-compile.fixture';
import { join } from 'node:path';
import type { Component } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { FOLLOWS } from '../port/body-derived.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

type IPort = { Parent: Component; seen: string[] };

const ROOT_TAG = 90_672;
const fabric = installRecordingFabric();
const ported = portSource(
  'body-derived-follows-svelte',
  FOLLOWS,
  PORT_TARGET.svelte,
);
const port: IPort = await import(
  /* @vite-ignore */ join(ported.outDir, ported.entryOut)
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const hintOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.accessibilityHint;

describe('a derived value in a Svelte port, at run time', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('preserves the resolved type of a promise asserted inside a callback', () => {
    const output = portSource(
      'svelte-promise-assertion',
      {
        'index.tsx': `
          import { useCallback } from 'react';
          import { View } from 'react-native';
          export function Capture() {
            const capture = useCallback(() => Promise.resolve('file') as Promise<string>, []);
            return <View onLayout={capture} />;
          }
        `,
      },
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(output.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('updates the same host through an animated component imported under an alias', async () => {
    const output = portSource(
      'svelte-animated-import',
      {
        'Page.tsx': `
        import { View, type ViewProps } from 'react-native';
        export type Page = { select(index: number): void };
        export function Page({ style }: ViewProps) {
          return <View testID="animated-page" style={style} />;
        }
      `,
        'index.ts': `
        import { Animated as Motion } from 'react-native';
        import { Page as Panel } from './Page';
        export const AnimatedPage = Motion.createAnimatedComponent(Panel);
        export const opacity = new Motion.Value(0.25);
        export const onScroll = Motion.event([{ nativeEvent: { offset: opacity } }], { useNativeDriver: false });
        export function local(Motion: { createAnimatedComponent: (page: typeof Panel) => string }) {
          return Motion.createAnimatedComponent(Panel);
        }
      `,
      },
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(output.outDir, PORT_TARGET.svelte)).toEqual([]);
    const page = await import(
      /* @vite-ignore */ join(output.outDir, output.entryOut)
    );
    expect(page.local({ createAnimatedComponent: () => 'local' })).toBe(
      'local',
    );
    const tree = createLiveTree(fabric);
    mount(ROOT_TAG, page.AnimatedPage, { style: { opacity: page.opacity } });
    await tick();
    const current = () =>
      tree.findLive(
        tree.appRoot(),
        node => node.payload.testID === 'animated-page',
      );
    const first = current();
    expect(first?.payload.opacity).toBe(0.25);
    page.onScroll({ nativeEvent: { offset: 0.75 } });
    await tick();
    expect(current()?.payload.opacity).toBe(0.75);
    expect(current()?.handle).toBe(first?.handle);
  });

  it('does not mount children outside a component that only reads them', async () => {
    const output = portSource(
      'svelte-read-children',
      {
        'index.tsx': `
      import { View, type ViewProps } from 'react-native';
      function Summary({ ...props }: ViewProps) {
        const label = props.children ? 'present' : 'empty';
        return <View testID="summary" accessibilityHint={label} />;
      }
      export function Parent() {
        return <Summary><View testID="hidden-page" /></Summary>;
      }
    `,
      },
      PORT_TARGET.svelte,
    );
    const { Parent }: { Parent: Component } = await import(
      /* @vite-ignore */ join(output.outDir, output.entryOut)
    );
    mount(ROOT_TAG, Parent);
    await tick();
    expect(hintOf('summary')).toBe('present');
    expect(
      fabric.find(node => node.props.testID === 'hidden-page'),
    ).toBeUndefined();
  });

  it('restores an imported fallback after the parent clears the prop', async () => {
    const source = `
      import { useState } from 'react';
      import { View } from 'react-native';
      import { fallback } from './defaults';
      export function Box({ label = fallback }: { label?: string }) {
        return <View testID="fallback-box" accessibilityHint={label} />;
      }
      export function Parent() {
        const [label, setLabel] = useState<string | undefined>();
        return <View testID="fallback-parent" onLayout={() => setLabel(label === undefined ? 'custom' : undefined)}>
          <Box label={label} />
        </View>;
      }`;
    const output = portSource(
      'svelte-imported-fallback',
      {
        'index.tsx': source,
        'defaults.ts': "export const fallback = 'default';",
      },
      PORT_TARGET.svelte,
    );
    const { Parent }: { Parent: Component } = await import(
      /* @vite-ignore */ join(output.outDir, output.entryOut)
    );
    mount(ROOT_TAG, Parent);
    await tick();
    const parent = fabric.find(node => node.props.testID === 'fallback-parent');
    const tree = createLiveTree(fabric);
    const label = () =>
      tree.findLive(
        tree.appRoot(),
        node => node.props.testID === 'fallback-box',
      )?.props.accessibilityHint;
    const first = label();
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await tick();
    const custom = label();
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await tick();

    expect([first, custom, label()]).toEqual(['default', 'custom', 'default']);
  });

  it('follows the prop, and the call is made again', async () => {
    mount(ROOT_TAG, port.Parent);
    await tick();
    const parent = fabric.find(node => node.props.testID === 'parent');
    const first = hintOf('A');
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await tick();

    expect([first, hintOf('B'), port.seen]).toEqual(['aa', 'bb', ['a', 'b']]);
  });
});
