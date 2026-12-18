// As React's, a ported effect runs once the engine has committed what it writes to
import { join } from 'node:path';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { NATIVE_WRITES } from '../port/effect-timing.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_792;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const propsOf = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID)?.props;

describe('a native write of an effect, in a Svelte port', () => {
  it('reaches the node on mount and after the state that brings one in', async () => {
    const ported = portSource(
      'effect-timing-svelte',
      NATIVE_WRITES,
      PORT_TARGET.svelte,
    );
    const port: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, ported.entryOut)
    );

    mount(ROOT_TAG, port.Box);
    await tick();
    const mounted = propsOf('outer')?.nativeID;
    const outer = fabric.find(node => node.props.testID === 'outer');
    fabric.fireEvent(Object(outer?.instanceHandle), 'topLayout', {});
    await tick();
    const late = propsOf('late');
    unmount(ROOT_TAG);

    expect([mounted, late?.nativeID, late?.accessibilityHint]).toEqual([
      'mounted',
      'shown',
      'every',
    ]);
  });
});
