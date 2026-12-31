// A Svelte parent's attachment and the component's own ref box are filled with one node
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { IHostInstance } from '@symbiote-native/svelte';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { CALLBACK_REF, MERGED_REF } from '../port/ref-merge.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/ref-merge-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_782;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe('merged refs, in a Svelte port', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('forwards the decorated host and clears the local ref on unmount', async () => {
    const ported = portSource(
      'callback-svelte',
      CALLBACK_REF,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);
    const calls: (string | null)[] = [];
    mount(ROOT_TAG, parent, {
      Box: port.Box,
      onNode: (node: (IHostInstance & { capture: () => string }) | null) =>
        calls.push(node === null ? null : node.capture()),
    });
    await tick();
    unmount(ROOT_TAG);
    expect(calls).toEqual(['hi', null]);
    expect(port.events).toEqual(['attach', 'detach']);
  });

  it('give the component and its parent the same node', async () => {
    const ported = portSource(
      'ref-merge-svelte',
      MERGED_REF,
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);
    const taken: (IHostInstance | null)[] = [];

    mount(ROOT_TAG, parent, {
      Box: port.Box,
      onNode: (node: IHostInstance | null) => taken.push(node),
    });
    await tick();
    taken[0]?.setNativeProps({ testID: 'parent' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'parent',
    );

    expect(marked.map(node => [node.viewName, node.props.nativeID])).toEqual([
      ['RCTText', 'own'],
    ]);
  });
});
