// Markup held in a local is drawn from the state it reads, as in React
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
import { HELD_MARKUP } from './markup-locals.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_820;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const isDrawn = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID) !==
  undefined;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'markup in locals, run in %s',
  target => {
    it('draws each where it stood, and the late one once its state says so', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`markup-locals/${target}`, HELD_MARKUP, target);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Box) });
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
  },
);
