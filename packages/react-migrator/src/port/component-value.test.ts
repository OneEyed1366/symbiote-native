// As a web view hangs a static helper on the component it exports
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { View } from 'react-native';",
    'type IProps = { id: string };',
    'function Inner({ id }: IProps) {',
    '  return <View testID={id} />;',
    '}',
    'export const Box = Object.assign(Inner, { isSupported: () => true });',
  ].join('\n'),
};

const ROOT_TAG = 90_860;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a component as a value, in %s',
  target => {
    it('is still the component, with what the module added to it', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`component-value/${target}`, FILES, target);
      expect(statusOf(ported, 'Inner')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component & { isSupported: () => boolean } } =
        await import(/* @vite-ignore */ join(ported.outDir, entry));
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Box, { id: 'drawn' }) });
      await tick();
      const isDrawn =
        fabric.find(node => node.props.testID === 'drawn') !== undefined;
      unmount(ROOT_TAG);

      expect([isDrawn, port.Box.isSupported()]).toEqual([true, true]);
    });
  },
);
