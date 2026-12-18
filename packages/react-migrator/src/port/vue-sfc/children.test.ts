import { join } from 'node:path';
import { h } from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';
import {
  Children as ReactChildren,
  createElement,
  isValidElement,
} from 'react';
import { expect, it } from 'vitest';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('keeps the page key on a mapped wrapper without changing the callback input', async () => {
  const port = portSource(
    'vue-page-wrappers',
    {
      'index.ts':
        "import { Children } from 'react'; export const map = Children.map;",
    },
    PORT_TARGET.vueSfc,
  );
  const { map } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const page = h('view', { key: 'page:=' });
  const source = [[page], [page]];
  const react = createElement('view', { key: 'page:=' });
  for (const key of [undefined, 'wrapper/']) {
    const actual = map(source, (child: VNode) => {
      expect(child.key).toBe('page:=');
      return h('view', { key }, [child]);
    });
    const expected = ReactChildren.map([[react], [react]], child =>
      createElement('view', { key }, child),
    );
    expect(actual.map((child: VNode) => child.key)).toEqual(
      expected.map(child => child.key),
    );
  }
});

it('assigns positional keys without collapsing repeated keys from different child lists', async () => {
  const ported = portSource(
    'vue-child-keys',
    {
      'index.ts':
        "import { Children } from 'react'; export const list = (children: unknown) => Children.toArray(children);",
    },
    PORT_TARGET.vueSfc,
  );
  const { list }: { list: (children: unknown) => VNode[] } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const source = [
    [h('view', { key: 'page:=a' })],
    [h('view', { key: 'page:=a' }), h('view')],
  ];
  const reference = [
    [createElement('view', { key: 'page:=a' })],
    [createElement('view', { key: 'page:=a' }), createElement('view')],
  ];

  expect(list(source).map(child => child.key)).toEqual(
    ReactChildren.toArray(reference)
      .filter(isValidElement)
      .map(child => child.key),
  );
  expect(source.flat().map(child => child.key)).toEqual([
    'page:=a',
    'page:=a',
    null,
  ]);
});
