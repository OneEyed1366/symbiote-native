// Markup held in a local is drawn from the state it reads, in a Svelte port
import { join } from 'node:path';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { HELD_MARKUP } from '../port/markup-locals.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_821;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const isDrawn = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID) !==
  undefined;

describe('markup in locals, run in a Svelte port', () => {
  it('draws each where it stood, and the late one once its state says so', async () => {
    const ported = portSource(
      'markup-locals-svelte',
      HELD_MARKUP,
      PORT_TARGET.svelte,
    );
    const port: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, ported.entryOut)
    );

    mount(ROOT_TAG, port.Box);
    await tick();
    const first = [isDrawn('head'), isDrawn('extra')];
    const outer = fabric.find(node => node.props.testID === 'outer');
    fabric.fireEvent(Object(outer?.instanceHandle), 'topLayout', {});
    await tick();
    const then = [isDrawn('head'), isDrawn('extra')];
    unmount(ROOT_TAG);

    expect([first, then]).toEqual([
      [true, false],
      [true, true],
    ]);
  });
});
