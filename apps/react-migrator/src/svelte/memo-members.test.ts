// Each name of a destructured memo follows the memo, in a Svelte port
import { join } from 'node:path';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { MEMO_MEMBERS } from '../port/memo-members.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_802;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const boxProps = () =>
  live.findLive(live.appRoot(), node => node.props.testID === 'box')?.props;

describe('a memo taken apart, run in a Svelte port', () => {
  it('follows the prop through both names', async () => {
    const ported = portSource(
      'memo-members-svelte',
      MEMO_MEMBERS,
      PORT_TARGET.svelte,
    );
    const port: { Parent: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, ported.entryOut)
    );

    mount(ROOT_TAG, port.Parent);
    await tick();
    const first = [boxProps()?.nativeID, boxProps()?.accessibilityLabel];
    const parent = fabric.find(node => node.props.testID === 'parent');
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await tick();
    const then = [boxProps()?.nativeID, boxProps()?.accessibilityLabel];
    unmount(ROOT_TAG);

    expect([first, then]).toEqual([
      ['A', '1'],
      ['BB', '2'],
    ]);
  });
});
