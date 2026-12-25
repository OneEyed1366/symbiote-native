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

it('replaces cloned element children when called with extra child arguments', async () => {
  const ported = portSource(
    'vue-clone-children',
    {
      'index.ts':
        "import { cloneElement } from 'react'; export const clone = cloneElement;",
    },
    PORT_TARGET.vueSfc,
  );
  const { clone } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const original = h('view', { id: 'a' }, [h('text', 'old')]);
  const single = h('text', 'new');
  const replacedSingle: VNode = clone(original, { id: 'b' }, single);
  expect(replacedSingle.props?.id).toBe('b');
  expect(replacedSingle.children).toEqual([single]);
  expect(replacedSingle.shapeFlag & 16).toBe(16);

  const replacedMany: VNode = clone(
    original,
    { id: 'c' },
    h('text', '1'),
    h('text', '2'),
  );
  expect(replacedMany.props?.id).toBe('c');
  expect(Array.isArray(replacedMany.children)).toBe(true);
  expect((replacedMany.children as VNode[]).length).toBe(2);
  expect(replacedMany.shapeFlag & 16).toBe(16);

  const replacedText: VNode = clone(original, { id: 'd' }, 'hello');
  expect(replacedText.props?.id).toBe('d');
  expect(replacedText.children).toBe('hello');
  expect(replacedText.shapeFlag & 8).toBe(8);
});

it('keeps children readable and re-clonable through props.children like React', async () => {
  const ported = portSource(
    'vue-clone-props-children',
    {
      'index.ts':
        "import { Children, cloneElement } from 'react'; export const clone = cloneElement; export const only = Children.only;",
    },
    PORT_TARGET.vueSfc,
  );
  const { clone, only } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );

  const inner = h('text', 'inner');
  const original = h('view', { id: 'a' }, [inner]);
  const cloned: VNode & { props: Record<string, unknown> } = clone(original, {
    collapsable: false,
  });
  const reCloned: VNode = clone(
    cloned,
    { collapsable: false },
    cloned.props.children,
  );
  expect(Array.isArray(reCloned.children)).toBe(true);
  expect((reCloned.children as VNode[])[0]).toBe(inner);

  const Host = () => null;
  const componentChild = h(Host, {}, { default: () => [h('text', 'slot')] });
  const slotCloned: VNode & { props: Record<string, unknown> } = clone(
    componentChild,
    {},
  );
  const slotOnly: VNode = only(slotCloned.props.children);
  expect(slotOnly.type).toBe('text');
  const slotReCloned: VNode = clone(
    slotCloned,
    {},
    slotOnly ? only(slotCloned.props.children) : null,
  );
  expect(Array.isArray(slotReCloned.children)).toBe(true);
});

it('turns a function extra child into a Vue slots object instead of an array of functions', async () => {
  const ported = portSource(
    'vue-clone-fn-children',
    {
      'index.ts':
        "import { cloneElement } from 'react'; export const clone = cloneElement;",
    },
    PORT_TARGET.vueSfc,
  );
  const { clone } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const fn = () => [h('text', 'from-slot')];
  const cloned: VNode = clone(h('view', {}, [h('text', 'old')]), {}, fn);
  expect(cloned.shapeFlag & 32).toBe(32);
  expect(cloned.shapeFlag & 16).toBe(0);
});
