// `isValidElement` tells an element from text or nothing among the children a slot hands out
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// What a lazy pager keys each page by
const SOURCE = [
  "import { Children, isValidElement } from 'react';",
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'const pageKey = (child: ReactNode) => String(isValidElement(child) ? child.key : undefined);',
  'export function Keys({ children }: { children?: ReactNode }) {',
  '  const keys = Children.toArray(children).map(pageKey);',
  "  return <View testID={keys.join(',')} />;",
  '}',
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'isValidElement in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `valid-element-${target}`,
        { 'index.tsx': SOURCE },
        target,
      );

      expect(statusOf(ported, 'Keys')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const ROOT_TAG = 90_777;
const run = portSource(
  'valid-element-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueSfc,
);
const port: { Keys: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();

describe('isValidElement at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('reads the key of each element the slot hands out', async () => {
    const pages = () => [
      h('view', { key: 'first' }),
      h('view', { key: 'second' }),
    ];
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Keys, null, pages) }),
    );
    await nextTick();

    expect(
      fabric.find(node => node.props.testID === '.$first,.$second'),
    ).toBeDefined();
  });
});
