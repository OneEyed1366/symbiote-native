// A Solid parent's `ref` and the component's own box are filled with one node
import { createComponent, onCleanup } from 'solid-js';
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { CALLBACK_REF, MERGED_REF } from '../port/ref-merge.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_781;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe('merged refs, in a Solid port', () => {
  it('delivers the handle of a component selected from props', async () => {
    const ported = portSource(
      'solid-live-dynamic-ref',
      {
        'index.tsx': `
        import { forwardRef, type ComponentType, type Ref } from 'react';
        type Props = { Component: ComponentType<{ ref?: Ref<{ marker: string }> }> };
        export const Outer = forwardRef<{ marker: string }, Props>(({ Component }, ref) => <Component ref={ref} />);
      `,
      },
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    const { Outer } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );
    const handle = { marker: 'custom' };
    const seen: unknown[] = [];
    const Child = (props: { ref?: (node: typeof handle | null) => void }) => {
      props.ref?.(handle);
      onCleanup(() => props.ref?.(null));
      return null;
    };
    mount(ROOT_TAG, () =>
      createComponent(Outer, {
        Component: Child,
        ref: (node: unknown) => {
          seen.push(node);
        },
      }),
    );
    try {
      await tick();
      expect(seen).toEqual([handle]);
    } finally {
      unmount(ROOT_TAG);
      fabric.reset();
    }
    expect(seen).toEqual([handle, null]);
  });

  it('delivers a combined callback and object ref to the same host and clears them', async () => {
    const source = new URL(
      '../../node_modules/react-native-keyboard-controller/src/components/hooks/useCombinedRef.ts',
      import.meta.url,
    );
    const ported = portSource(
      'solid-live-combined-ref',
      {
        'useCombinedRef.ts': readFileSync(source, 'utf8'),
        'index.tsx': `
        import { forwardRef, useRef } from 'react';
        import { View } from 'react-native';
        import useCombinedRef from './useCombinedRef';
        export const Box = forwardRef<View, { register: (ref: { current: unknown }) => void }>(({ register }, ref) => {
          const local = useRef<View>(null);
          register(local);
          const combined = useCombinedRef(ref, local);
          return <View ref={combined} testID="combined" />;
        });
      `,
      },
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    const { Box } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );
    let local: { current: unknown } = { current: null };
    const seen: unknown[] = [];
    mount(ROOT_TAG, () =>
      createComponent(Box, {
        register: (ref: typeof local) => {
          local = ref;
        },
        ref: (node: unknown) => {
          seen.push(node);
        },
      }),
    );
    try {
      await tick();
      const host = fabric.find(
        entry => entry.props.testID === 'combined',
      )?.handle;
      expect(host).toBeDefined();
      expect(seen).toEqual([host]);
      expect(local.current).toBe(host);
    } finally {
      unmount(ROOT_TAG);
      fabric.reset();
    }
    expect(seen.at(-1)).toBeNull();
    expect(local.current).toBeNull();
  });

  it('forwards the decorated host and clears both refs on unmount', async () => {
    const ported = portSource(
      'callback-solid',
      CALLBACK_REF,
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    type IShot = ISymbioteNode & { capture: () => string };
    const port: {
      Box: (props: {
        label: string;
        ref: (node: IShot | null) => void;
      }) => JSX.Element;
      events: string[];
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
    const calls: (string | null)[] = [];
    mount(ROOT_TAG, () =>
      createComponent(port.Box, {
        label: 'hi',
        ref: node => calls.push(node === null ? null : node.capture()),
      }),
    );
    await tick();
    unmount(ROOT_TAG);
    fabric.reset();
    expect(calls).toEqual(['hi', null]);
    expect(port.events).toEqual(['attach', 'detach']);
  });

  it('give the component and its parent the same node', async () => {
    const ported = portSource('ref-merge-solid', MERGED_REF, PORT_TARGET.solid);
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    const port: {
      Box: (props: {
        label: string;
        ref: (node: ISymbioteNode) => void;
      }) => JSX.Element;
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
    const taken: ISymbioteNode[] = [];

    mount(ROOT_TAG, () =>
      createComponent(port.Box, { label: 'hi', ref: node => taken.push(node) }),
    );
    await tick();
    taken[0]?.setNativeProps({ testID: 'parent' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'parent',
    );
    unmount(ROOT_TAG);

    expect(marked.map(node => [node.viewName, node.props.nativeID])).toEqual([
      ['RCTText', 'own'],
    ]);
  });
});
