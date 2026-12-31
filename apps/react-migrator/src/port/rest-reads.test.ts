// A rest the component also reads, as a web view asks whether a scroll handler was passed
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
    'type IProps = { id: string; onScroll?: () => void; label?: string };',
    'export function Box({ id, ...rest }: IProps) {',
    "  const label = String(rest.label ?? 'none');",
    '  return (',
    '    <View nativeID={id}>',
    '      <View',
    '        {...rest}',
    '        testID="inner"',
    '        accessibilityLabel={label}',
    "        accessibilityHint={rest.onScroll ? 'scrolls' : 'still'}",
    '      />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
};

const ROOT_TAG = 90_840;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a rest that is read, in %s',
  target => {
    it('reads what the caller passed, in the script and in the markup', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`rest-reads/${target}`, FILES, target);
      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      const passed = { id: 'x', label: 'hi', onScroll: () => {} };
      mount(ROOT_TAG, { render: (): VNode => h(port.Box, passed) });
      await tick();
      const inner = fabric.find(node => node.props.testID === 'inner')?.props;
      unmount(ROOT_TAG);

      expect([inner?.accessibilityLabel, inner?.accessibilityHint]).toEqual([
        'hi',
        'scrolls',
      ]);
    });
  },
);
