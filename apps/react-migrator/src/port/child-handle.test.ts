// As a picker focuses the platform picker it draws, through the handle that one exposes
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { CHILD_HANDLE_FILES, CHILD_HANDLE_PLAIN } from './child-handle.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_870;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a ref on a child, in %s',
  target => {
    it('reaches the handle the child exposes', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(
        `child-handle/${target}`,
        CHILD_HANDLE_FILES,
        target,
      );
      expect(statusOf(ported, 'Picker')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Picker: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Picker) });
      await tick();
      const open = fabric.find(node => node.props.testID === 'open');
      fabric.fireEvent(Object(open?.instanceHandle), 'topLayout', {});
      await tick();
      const isFocused =
        fabric.find(node => node.props.testID === 'focused') !== undefined;
      unmount(ROOT_TAG);

      expect(isFocused).toBe(true);
    });

    it('is refused on a child that hands out none', () => {
      const ported = portSource(
        `child-handle/plain-${target}`,
        CHILD_HANDLE_PLAIN,
        target,
      );

      expect(statusOf(ported, 'Holder')).toBe(
        'a ref other than the forwarded one',
      );
    });
  },
);
