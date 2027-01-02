import { join } from 'node:path';
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { ComputedRef, VNode } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = [
  "import { useState } from 'react';",
  'function useRows({ items }: { items: string[] }) {',
  '  const [initial] = useState(items[0]);',
  "  const [current, setCurrent] = useState('first');",
  '  const rows = items.filter(Boolean);',
  '  const keys = rows.map(item => item.toUpperCase());',
  '  if (items[0] !== current) setCurrent(items[0]);',
  '  return { initial, current, keys };',
  '}',
  'export function useList() {',
  "  const [items, setItems] = useState(['first']);",
  '  const visible = useRows({ items });',
  '  return { visible, setItems };',
  '}',
].join('\n');

const lazyPages = [
  "import { useState } from 'react';",
  "import { View } from 'react-native';",
  'export function usePages() {',
  '  const [current, setCurrent] = useState(0);',
  '  const pages = [0, 1].map(index => (',
  "    <View key={index} testID={index === current ? 'page' : 'placeholder'} />",
  '  ));',
  '  return { pages, setCurrent };',
  '}',
].join('\n');

type IPages = { pages: VNode[]; setCurrent: (index: number) => void };

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'draws native placeholders from a stateful hook in %s',
  async target => {
    const ported = portSource(
      `hook-pages/${target}`,
      { 'index.tsx': lazyPages },
      target,
    );
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
    const { usePages }: { usePages: () => ComputedRef<IPages> } = await import(
      /* @vite-ignore */ join(ported.outDir, ported.entryOut)
    );
    const root = defineComponent({
      setup() {
        const result = usePages();
        return () => h('view', { testID: 'pages' }, result.value.pages);
      },
    });
    const live = createLiveTree(installRecordingFabric());
    const rootTag = 90_797;
    mount(rootTag, root);
    try {
      await nextTick();
      const parent = live.findLive(
        live.appRoot(),
        node => node.props.testID === 'pages',
      );
      expect(parent?.children.map(node => node.props.testID)).toEqual([
        'page',
        'placeholder',
      ]);
    } finally {
      unmount(rootTag);
    }
  },
);

type IList = {
  visible: { initial: string; current: string; keys: string[] };
  setItems: (items: string[]) => void;
};

it('recomputes a stateful hook’s local list without resetting its initial state', async () => {
  const ported = portSource(
    'hook-argument-derivation',
    { 'index.ts': source },
    PORT_TARGET.vueTsx,
  );
  expect(typecheckPort(ported.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  const port: { useList: () => ComputedRef<IList> } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const results: ComputedRef<IList>[] = [];
  const root = defineComponent({
    setup() {
      results.push(port.useList());
      return () => null;
    },
  });
  installRecordingFabric();
  const rootTag = 90_796;
  mount(rootTag, root);
  try {
    await nextTick();
    const [list] = results;
    if (!list) throw new Error('Expected the mounted hook');
    expect(list.value.visible).toEqual({
      initial: 'first',
      current: 'first',
      keys: ['FIRST'],
    });

    list.value.setItems(['second', '', 'third']);
    await nextTick();

    expect(list.value.visible).toEqual({
      initial: 'first',
      current: 'second',
      keys: ['SECOND', 'THIRD'],
    });
  } finally {
    unmount(rootTag);
  }
});
