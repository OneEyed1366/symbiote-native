import {
  Children as ReactChildren,
  createElement,
  isValidElement,
} from 'react';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import {
  ANCHOR_COMPONENT,
  RAW_TEXT_COMPONENT,
  VOID_COMPONENT,
  appendChild,
  createElement as createHostNode,
  propsOf,
  setProp,
} from '@symbiote-native/engine';
import {
  Children,
  ChildToken,
  cloneElement,
  isToken,
  isValidElement as isRuntimeElement,
} from '@symbiote-native/engine/port-runtime';
import { drawData, isDrawnElement } from '@symbiote-native/engine/port-runtime';

it('exposes a drawable child key before it is passed to Children.toArray', () => {
  const element = drawData({ type: 'view', props: { key: 2 } });
  expect(element.key).toBe(createElement('view', { key: 2 }).key);

  const unkeyed = drawData({ type: 'view', props: {} });
  expect(unkeyed.key).toBe(createElement('view').key);
});

it('keeps an explicit clone key out of the props delivered to the page', () => {
  const original = drawData({
    type: 'view',
    props: { key: 'old', testID: 'page' },
  });
  const clone = cloneElement(original, { key: 'new' });

  expect(clone.key).toBe('new');
  expect(clone.props).toEqual({ testID: 'page' });
  expect(original.key).toBe('old');
  expect(original.props).toEqual({ testID: 'page' });
});

it('keeps the view and its content when cloning a visible child from a nested list', () => {
  const original = drawData({
    type: 'view',
    props: { key: 'page', testID: 'page' },
    children: 'content',
  });
  const [page] = Children.toArray([[original]]);
  if (!isDrawnElement(page)) throw new Error('Expected a drawable page');
  const clone = cloneElement(page, { style: { opacity: 0.5 } });

  expect(isDrawnElement(clone)).toBe(true);
  expect(clone).toMatchObject({
    type: 'view',
    key: '.0:$page',
    props: { testID: 'page', style: { opacity: 0.5 } },
    children: 'content',
  });
  expect(original.props.style).toBeUndefined();
});

it('keeps distinct keys when it flattens repeated keys from separate child lists', () => {
  const tokens = [
    [new ChildToken({ key: 'page:=a' })],
    [null, new ChildToken({ key: 'page:=a' }), new ChildToken({})],
  ];
  const react = [
    [createElement('view', { key: 'page:=a' })],
    [null, createElement('view', { key: 'page:=a' }), createElement('view')],
  ];

  const keys = Children.toArray(tokens)
    .filter(isToken)
    .map(child => child.key);
  const expected = ReactChildren.toArray(react)
    .filter(isValidElement)
    .map(child => child.key);
  expect(keys).toEqual(expected);
});

it('keeps React keys when pages are wrapped or mapped to several elements', () => {
  const key = 'source/:=';
  const page = drawData({ type: 'view', props: { key } });
  const upstream = createElement('view', { key });
  const actual: readonly unknown[] | null | undefined = Children.map(
    [[page], page],
    (child: { key: string }) => {
      expect(child.key).toBe(key);
      return [
        drawData({ type: 'view', props: {} }),
        drawData({ type: 'view', props: { key: 'wrapper/' } }),
      ];
    },
  );
  const expected: readonly unknown[] = ReactChildren.map(
    [[upstream], upstream],
    () => [createElement('view'), createElement('view', { key: 'wrapper/' })],
  );
  expect(actual?.filter(isDrawnElement).map(element => element.key)).toEqual(
    expected.filter(isValidElement).map(element => element.key),
  );

  const wrapped = Children.map([page], () =>
    drawData({ type: 'view', props: {} }),
  );
  const upstreamWrapped = ReactChildren.map([upstream], () =>
    createElement('view'),
  );
  expect(wrapped?.filter(isDrawnElement).map(element => element.key)).toEqual(
    upstreamWrapped.map(element => element.key),
  );
});

it('infers the leaf type of mapped pages declared as a recursive list', () => {
  type IPages = ReturnType<typeof drawData> | IPages[];
  const page = drawData({ type: 'view', props: { key: 'page' } });
  const mapped = Children.map([page], (): IPages => [[page]]);

  expect(mapped[0]?.type).toBe('view');

  const target = PORT_TARGET.angular;
  const ported = portSource(
    'recursive-mapped-children',
    {
      'index.ts': `
    import { Children } from 'react';
    type IList = string | IList[];
    export function labels(markup: IList) {
      return Array.isArray(markup) ? Children.map(markup, (child: IList) => child) : markup;
    }
  `,
    },
    target,
  );
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});
it('narrows an unannotated child with isValidElement in Children callbacks', () => {
  const target = PORT_TARGET.solid;
  const ported = portSource(
    'unannotated-child-narrowing',
    {
      'index.ts': `
        import { Children, isValidElement } from 'react';
        export function types(children: unknown) {
          const types: unknown[] = [];
          Children.forEach(children, child => {
            if (!isValidElement(child)) return;
            types.push(child.type);
          });
          return Children.map(children, child => {
            if (!isValidElement(child)) return null;
            return child.type;
          });
        }
      `,
    },
    target,
  );
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});

it('accepts an explicitly narrowed child in Children.forEach', () => {
  const target = PORT_TARGET.solid;
  const ported = portSource(
    'annotated-foreach-child',
    {
      'index.ts': `
        import { Children } from 'react';
        export function labels(children: unknown) {
          const labels: string[] = [];
          Children.forEach(children, (child: { key: string }) => {
            labels.push(child.key);
          });
          return labels;
        }
      `,
    },
    target,
  );
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});

it('counts and visits the same empty positions as React', () => {
  const sparse = ['last'];
  sparse.length += 1;
  for (const input of [
    null,
    undefined,
    false,
    ['first', [null, false, undefined], sparse],
  ]) {
    const expected: unknown[] = [];
    const actual: unknown[] = [];
    ReactChildren.forEach<unknown>(input, (child, index) =>
      expected.push([child, index]),
    );
    Children.forEach(input, (child, index) => actual.push([child, index]));
    expect({ count: Children.count(input), visits: actual }).toEqual({
      count: ReactChildren.count(input),
      visits: expected,
    });
  }
});

it('maps holes at their original positions and omits empty results, like React', () => {
  const input = ['skip', null, false, undefined, 'last'];
  input.length += 1;
  const read = (child: string | boolean | null | undefined, index: number) =>
    child === 'skip' ? null : [child, index];

  expect(Children.map(input, read)).toEqual(ReactChildren.map(input, read));
  expect(Children.map(undefined, read)).toBe(
    ReactChildren.map(undefined, read),
  );
});

it('preserves a flattened child key when cloning props and accepts an explicit replacement', () => {
  const child = Children.toArray([new ChildToken({ key: 'page' })]).find(
    isToken,
  );
  if (!child) throw new Error('Expected the keyed child');

  expect(cloneElement(child, { selected: true }).key).toBe(child.key);
  expect(cloneElement(child, { key: 'replacement' }).key).toBe('replacement');
});

it('clones a live view with its content and overrides only the requested props', () => {
  installRecordingFabric();
  const host = createHostNode('RCTView');
  const child = createHostNode('RCTView');
  appendChild(host, child);
  setProp(host, 'testID', 'page');
  setProp(host, 'accessible', false);
  const [page] = Children.toArray([host]);
  if (!isRuntimeElement(page)) throw new Error('Expected a live page');
  const clone = cloneElement(page, { accessible: true });
  expect(isDrawnElement(clone)).toBe(true);
  expect(clone).toMatchObject({
    type: 'RCTView',
    props: { testID: 'page', accessible: true },
    children: [child],
  });
  expect(propsOf(host).accessible).toBe(false);

  const replacedHost = cloneElement(host, { accessible: true }, 'host-child');
  expect(replacedHost.children).toBe('host-child');
  expect(replacedHost.props).toEqual({
    testID: 'page',
    accessible: true,
    children: 'host-child',
  });
});

it('replaces children with variadic arguments like React.cloneElement', () => {
  const original = drawData({
    type: 'view',
    props: { testID: 'wrap', children: 'from-original-props' },
    children: 'original',
  });

  const single = cloneElement(
    original,
    { children: 'from-extra-props', accessible: true },
    'replaced',
  );
  expect(single.children).toBe('replaced');
  expect(single.props).toEqual({
    testID: 'wrap',
    accessible: true,
    children: 'replaced',
  });
  expect(original.children).toBe('original');

  const multiple = cloneElement(original, { accessible: false }, 'a', 'b');
  expect(multiple.children).toEqual(['a', 'b']);
  expect(multiple.props.children).toEqual(['a', 'b']);

  const cleared = cloneElement(original, undefined, undefined);
  expect(cleared.children).toBeUndefined();
  expect(cleared.props.children).toBeUndefined();

  const token = new ChildToken({ testID: 'tok', children: 'old' });
  const clonedToken = cloneElement(token, { testID: 'tok2' }, 'one', 'two');
  expect(isToken(clonedToken)).toBe(true);
  expect(clonedToken.props).toEqual({
    testID: 'tok2',
    children: ['one', 'two'],
  });

  installRecordingFabric();
  const host = createHostNode('RCTView');
  const child = createHostNode('RCTView');
  appendChild(host, child);
  const clonedHost = cloneElement(host, { accessible: true }, 'host-child');
  expect(clonedHost.children).toBe('host-child');
  expect(clonedHost.props).toEqual({
    accessible: true,
    children: 'host-child',
  });
});

it('accepts tokens, drawn elements, and live host nodes while rejecting non-elements', () => {
  const token = new ChildToken({ key: 'token' });
  const drawn = drawData({ type: 'view', props: { key: 'drawn' } });
  const host = createHostNode('RCTView');
  const anchor = createHostNode(ANCHOR_COMPONENT);
  const voidNode = createHostNode(VOID_COMPONENT);
  const rawText = createHostNode(RAW_TEXT_COMPONENT);

  for (const valid of [token, drawn, host]) {
    expect(isRuntimeElement(valid)).toBe(true);
  }
  for (const invalid of [
    anchor,
    voidNode,
    rawText,
    {},
    { props: {} },
    { type: 'view', props: {} },
    'text',
    true,
    42,
    false,
    null,
    undefined,
    [],
  ]) {
    expect(isRuntimeElement(invalid)).toBe(false);
  }

  expect(Children.toArray([host])).toEqual([host]);
  expect(Children.toArray([host])[0]).toBe(host);
  expect(Children.map([host], () => host)[0]).toBe(host);
  expect(Children.only(host)).toBe(host);
  expect(() => Children.only({ props: {} })).toThrow();
  expect(() => Children.only(anchor)).toThrow();
  expect(() => Children.only(voidNode)).toThrow();
  expect(() => Children.only(rawText)).toThrow();
});

it('typechecks variadic cloneElement calls with extra children in Angular', () => {
  const ported = portSource(
    'angular-variadic-clone-element',
    {
      'index.ts': `
        import { cloneElement } from 'react';
        import type { ReactElement } from 'react';
        export function wrap(
          child: ReactElement<{ collapsable?: boolean; children?: unknown }>,
        ) {
          return cloneElement(child, { collapsable: false }, child.props.children);
        }
        export function pair(
          child: ReactElement<{ collapsable?: boolean; children?: unknown }>,
          first: unknown,
          second: unknown,
        ) {
          return cloneElement(child, { collapsable: false }, first, second);
        }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
});
