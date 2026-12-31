// As React's, a ported effect runs once the engine has committed what it writes to
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { NATIVE_WRITES } from './effect-timing.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_790;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const propsOf = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID)?.props;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a native write of an effect, in %s',
  target => {
    it('reaches the node on mount and after the state that brings one in', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(
        `effect-timing/${target}`,
        NATIVE_WRITES,
        target,
      );
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Box) });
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
  },
);
