// As a web view numbers each instance from a counter of its module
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
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'let issued = 0;',
    'export function Tag() {',
    '  const mine = React.useRef(`tag-${(issued += 1)}`).current;',
    '  return <View testID={mine} />;',
    '}',
  ].join('\n'),
};

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'keeps the imported type of a lazily initialized module variable in %s',
  target => {
    const port = portSource(
      `module-state-types/${target}`,
      {
        'names.ts': 'export const first = "first";',
        'index.tsx': `
          import { View } from 'react-native';
          import type { first as initial } from './names';
          let cached: typeof initial | undefined;
          export function Tag() {
            if (!cached) cached = 'first';
            return <View testID={cached} />;
          }`,
      },
      target,
    );
    expect(statusOf(port, 'Tag')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

const ROOT_TAG = 90_850;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'module state, in %s',
  target => {
    it('is one counter for every instance', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`module-state/${target}`, FILES, target);
      expect(statusOf(ported, 'Tag')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Tag: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h('view', {}, [h(port.Tag), h(port.Tag)]),
      });
      await tick();
      const found = ['tag-1', 'tag-2'].map(
        testID =>
          fabric.find(node => node.props.testID === testID) !== undefined,
      );
      unmount(ROOT_TAG);

      expect(found).toEqual([true, true]);
    });
  },
);
