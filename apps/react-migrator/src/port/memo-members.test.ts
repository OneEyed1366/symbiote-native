// Each name of a destructured memo follows the memo, as in React
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { MEMO_BOX, MEMO_HEADLESS, MEMO_MEMBERS } from './memo-members.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_800;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const boxProps = () =>
  live.findLive(live.appRoot(), node => node.props.testID === 'box')?.props;

describe.each([
  [PORT_TARGET.vueSfc, MEMO_BOX],
  [PORT_TARGET.vueTsx, MEMO_BOX],
  [PORT_TARGET.solid, MEMO_BOX],
  [PORT_TARGET.svelte, MEMO_BOX],
  [PORT_TARGET.angular, MEMO_HEADLESS],
])('a memo taken apart, in %s', (target, source) => {
  it('is ported and passes tsc', () => {
    const ported = portSource(`memo-members-types/${target}`, source, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a memo taken apart, run in %s',
  target => {
    it('follows the prop through both names', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`memo-members/${target}`, MEMO_MEMBERS, target);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Parent: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Parent) });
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
  },
);
