// Callback-ref components expose attached methods and host node on `bind:this`
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writable } from 'svelte/store';
import { afterEach, describe, expect, it } from 'vitest';
import { findNodeHandle } from '@symbiote-native/svelte';
import type { IHostInstance } from '@symbiote-native/svelte';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { CALLBACK_REF } from '../port/ref-merge.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/callback-ref-bind-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_783;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

type IBoxInstance = {
  capture?: () => string;
  snap?: () => string;
  current?: IHostInstance | null;
};

const ALIASED_CALLBACK_REF = {
  'index.tsx': `
    import * as React from 'react';
    import { View } from 'react-native';
    type Shot = React.ComponentRef<typeof View> & { snap: () => string };
    export const Box = React.forwardRef<Shot, { label: string }>(({ label }, parent) => {
      const own = React.useRef<React.ComponentRef<typeof View> | null>(null);
      const capture = React.useCallback(() => own.current ? label : 'gone', [label]);
      const setRoot = React.useCallback((node: React.ComponentRef<typeof View> | null) => {
        own.current = node;
        if (node) (node as Shot).snap = capture;
        if (typeof parent === 'function') parent(node as Shot | null);
        else if (parent) parent.current = node as Shot | null;
      }, [capture, parent]);
      return <View ref={setRoot} />;
    });
  `,
};

// Only the callback ref adds `capture` to `IHostInstance`
function captureOf(node: IHostInstance | null): () => unknown {
  if (!node || !('capture' in node) || typeof node.capture !== 'function')
    throw new Error('Expected a decorated host');
  const capture = node.capture;
  return () => capture();
}

describe('callback-ref forwarding on bind:this in a Svelte port', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('exposes the attached method and live host node on bind:this while keeping attach working', async () => {
    const ported = portSource(
      'callback-bind-svelte',
      CALLBACK_REF,
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);

    let bound: IBoxInstance | undefined;
    const attached: (IHostInstance | null)[] = [];
    const label = writable('hi');
    mount(ROOT_TAG, parent, {
      label,
      Box: port.Box,
      onBind: (instance: IBoxInstance | undefined) => {
        bound = instance;
      },
      onAttach: (node: IHostInstance | null) => {
        attached.push(node);
      },
    });
    await tick();

    expect(typeof bound?.capture).toBe('function');
    expect(bound?.capture?.()).toBe('hi');
    expect(bound?.current).toBe(attached[0]);
    expect(findNodeHandle(bound?.current)).toBe(findNodeHandle(attached[0]));
    expect(typeof findNodeHandle(bound?.current)).toBe('number');
    const instance = bound;
    const node = attached[0] ?? null;
    const nodeCapture = captureOf(node);
    expect(nodeCapture()).toBe('hi');
    label.set('updated');
    await tick();
    expect(bound).toBe(instance);
    expect(instance?.capture?.()).toBe('updated');
    expect(nodeCapture()).toBe('updated');
    expect(instance?.current).toBe(node);
    expect(attached).toEqual([node]);

    unmount(ROOT_TAG);
    expect(attached).toEqual([node, null]);
    expect(instance?.current).toBeNull();
    expect(instance?.capture?.()).toBe('gone');
    expect(port.events).toEqual(['attach', 'detach']);
  });

  it('exposes an attached method under its property key when local name differs', async () => {
    const ported = portSource(
      'callback-bind-aliased-svelte',
      ALIASED_CALLBACK_REF,
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);

    let bound: IBoxInstance | undefined;
    const label = writable('hi');
    mount(ROOT_TAG, parent, {
      label,
      Box: port.Box,
      onBind: (instance: IBoxInstance | undefined) => {
        bound = instance;
      },
      onAttach: () => {},
    });
    await tick();

    expect(typeof bound?.snap).toBe('function');
    expect(bound?.snap?.()).toBe('hi');
    expect(typeof findNodeHandle(bound?.current)).toBe('number');
  });
});
