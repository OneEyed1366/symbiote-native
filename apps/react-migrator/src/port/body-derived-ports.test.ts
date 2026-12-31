// A value a component derives in its body follows what it was derived from, as a render would
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const HEAD = [
  "import { useState } from 'react';",
  "import { View } from 'react-native';",
];
// `title` is derived from a derived value, `hint` from a state alone
const DERIVED = [
  ...HEAD,
  'export function Box({ name }: { name: string }) {',
  '  const [count, setCount] = useState(0);',
  '  const label = `${name} ${count}`;',
  '  const title = label.toUpperCase();',
  "  const hint = count > 0 ? 'some' : 'none';",
  '  return <View testID={title} accessibilityHint={hint} onLayout={() => setCount(1)} />;',
  '}',
].join('\n');

// What no single value stands for yet: one `if` writes two of them
const ASSIGNED = [
  ...HEAD,
  'export function Box() {',
  '  const [count, setCount] = useState(0);',
  "  let hint = 'none';",
  "  let label = 'none';",
  '  if (count > 0) {',
  "    hint = 'some';",
  "    label = 'some';",
  '  }',
  '  return <View testID={hint} accessibilityHint={label} onLayout={() => setCount(1)} />;',
  '}',
].join('\n');
// One value written in steps
const STEPPED = [
  "import { View } from 'react-native';",
  'export function Box({ lines }: { lines: number }) {',
  '  let shown = Math.round(lines);',
  '  if (shown < 1) shown = 1;',
  '  if (shown > 9) {',
  '    shown = 9;',
  '  }',
  '  return <View testID={`lines ${shown}`} />;',
  '}',
].join('\n');
// As `SvgAst` of `react-native-svg`: fields of a prop taken into names, one of them `props`
const TAKEN_APART = [
  "import { View } from 'react-native';",
  'export function Box({ ast }: { ast: { props: { uri: string }; hint: string } | null }) {',
  '  if (!ast) return null;',
  '  const { props, hint: shown } = ast;',
  '  return <View testID={props.uri} accessibilityHint={shown} />;',
  '}',
].join('\n');

const REST_TAKEN = [
  ...HEAD,
  'export function Box({ source }: { source: { uri: string; hint: string } }) {',
  '  const { uri, ...others } = source;',
  '  return <View testID={uri} accessibilityHint={others.hint} />;',
  '}',
].join('\n');

const PUSHED = [
  ...HEAD,
  'export function Box() {',
  '  const [count, setCount] = useState(0);',
  '  const hints: string[] = [];',
  "  if (count > 0) hints.push('some');",
  '  return <View testID={hints.join()} onLayout={() => setCount(1)} />;',
  '}',
].join('\n');
// A write inside an effect happens when the effect runs, so it is no value of the body
const IN_EFFECT = [
  "import { useEffect, useRef, useState } from 'react';",
  "import { View } from 'react-native';",
  'export function Box() {',
  '  const [count, setCount] = useState(0);',
  '  const seen = useRef(0);',
  '  useEffect(() => {',
  '    seen.current = count;',
  '  }, [count]);',
  '  return <View onLayout={() => setCount(1)} />;',
  '}',
].join('\n');

// A call the render makes on a prop is made again when the prop changes
const CHECKED = [
  "import { useRef } from 'react';",
  "import { View } from 'react-native';",
  'function check(name: string) {',
  '  console.warn(name);',
  '}',
  'export function Box({ name }: { name: string }) {',
  "  const latest = useRef('');",
  '  latest.current = name;',
  '  check(name);',
  '  if (name.length > 1) console.warn(`long ${name}`);',
  '  return <View testID={name} onLayout={() => console.warn(latest.current)} />;',
  '}',
].join('\n');

// A value made through a function of the body follows what that function reads
const THROUGH = [
  "import { View } from 'react-native';",
  'export function Box({ name }: { name: string }) {',
  '  const shout = () => name.toUpperCase();',
  '  function twice() {',
  '    return name + name;',
  '  }',
  '  const loud = shout();',
  '  const both = twice();',
  '  return <View testID={loud} accessibilityHint={both} />;',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)('a value derived in the body, in a %s port', target => {
  it('ports and typechecks', () => {
    const ported = portSource(
      `body-derived-${target}`,
      { 'index.tsx': DERIVED },
      target,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it.each([
    ['assigned', ASSIGNED, 'hint is assigned in the body'],
    ['pushed', PUSHED, 'hints is assigned in the body'],
  ])('is refused where it is %s', (label, source, reason) => {
    const ported = portSource(
      `body-derived-${label}-${target}`,
      { 'index.tsx': source },
      target,
    );

    expect(statusOf(ported, 'Box')).toContain(reason);
  });

  it('ports fields taken apart, and it typechecks', () => {
    const files = { 'index.tsx': TAKEN_APART };
    const ported = portSource(`body-derived-apart-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('ports rest taken from a reactive prop, and it typechecks', () => {
    const files = { 'index.tsx': REST_TAKEN };
    const ported = portSource(`body-derived-rest-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('ports a value written in steps, and it typechecks', () => {
    const files = { 'index.tsx': STEPPED };
    const ported = portSource(`body-derived-stepped-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('ports a call made on a prop, and it typechecks', () => {
    const files = { 'index.tsx': CHECKED };
    const ported = portSource(`body-derived-checked-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('leaves a write an effect makes', () => {
    const files = { 'index.tsx': IN_EFFECT };
    const ported = portSource(`body-derived-effect-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
  });
});

const ROOT_TAG = 90_670;
const run = portSource(
  'body-derived-run',
  { 'index.tsx': DERIVED },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ join(run.outDir, 'index.ts')
);
const host = installRecordingFabric();
// A hook handed its value inside an object still sees the next one
const BAGGED = {
  'logic.ts': [
    "import { useMemo } from 'react';",
    'export function useShout({ value }: { value: string }) {',
    '  return useMemo(() => value.toUpperCase(), [value]);',
    '}',
  ].join('\n'),
  'index.tsx': [
    "import { View } from 'react-native';",
    "import { useShout } from './logic';",
    'export function Box({ name }: { name: string }) {',
    '  const loud = useShout({ value: name });',
    '  return <View testID={loud} />;',
    '}',
  ].join('\n'),
};
const bagged = portSource(
  'body-derived-run-bagged',
  BAGGED,
  PORT_TARGET.vueSfc,
);
const HANDED = {
  'logic.ts': BAGGED['logic.ts'].replace(
    '{ value }: { value: string }',
    'value: string',
  ),
  'index.tsx': BAGGED['index.tsx'].replace('{ value: name }', 'name'),
};
const handed = portSource(
  'body-derived-run-handed',
  HANDED,
  PORT_TARGET.vueSfc,
);
const through = portSource(
  'body-derived-run-through',
  { 'index.tsx': THROUGH },
  PORT_TARGET.vueSfc,
);
const helped: { Box: Component } = await import(
  /* @vite-ignore */ join(through.outDir, 'index.ts')
);
const checked = portSource(
  'body-derived-run-checked',
  { 'index.tsx': CHECKED },
  PORT_TARGET.vueSfc,
);
const calls: { Box: Component } = await import(
  /* @vite-ignore */ join(checked.outDir, 'index.ts')
);

describe('a value derived in the body, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('makes the call again on a new prop', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const name = ref('a');
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(calls.Box, { name: name.value }) }),
    );
    await nextTick();
    name.value = 'bb';
    await nextTick();
    const heard = warn.mock.calls.flat();
    warn.mockRestore();

    expect(heard).toEqual(['a', 'bb', 'long bb']);
  });

  it.each([
    ['as it is', handed],
    ['inside an object', bagged],
  ])('follows a prop handed to a hook %s', async (_, ported) => {
    expect(statusOf(ported, 'Box')).toBe('ported');
    const entry = join(ported.outDir, 'index.ts');
    const shouting: { Box: Component } = await import(/* @vite-ignore */ entry);
    const name = ref('a');
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(shouting.Box, { name: name.value }) }),
    );
    await nextTick();
    name.value = 'b';
    await nextTick();

    expect(host.find(node => node.props.testID === 'B')).toBeDefined();
  });

  it('follows a value made through a function of the body', async () => {
    // Names no other case draws, as the host keeps the nodes of every one of them
    const name = ref('c');
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(helped.Box, { name: name.value }) }),
    );
    await nextTick();
    name.value = 'd';
    await nextTick();

    expect(
      host.find(node => node.props.testID === 'D')?.props.accessibilityHint,
    ).toBe('dd');
  });

  it('follows a field taken apart from a prop', async () => {
    const files = { 'index.tsx': TAKEN_APART };
    const apart = portSource(
      'body-derived-run-apart',
      files,
      PORT_TARGET.vueSfc,
    );
    const entry = join(apart.outDir, 'index.ts');
    const taken: { Box: Component } = await import(/* @vite-ignore */ entry);
    const uri = ref<string | null>(null);
    const ast = () =>
      uri.value && { props: { uri: uri.value }, hint: uri.value };
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(taken.Box, { ast: ast() }) }),
    );
    await nextTick();
    uri.value = 'e';
    await nextTick();
    uri.value = 'f';
    await nextTick();

    expect(
      host.find(node => node.props.testID === 'f')?.props.accessibilityHint,
    ).toBe('f');
  });

  it('takes every step again on a new prop', async () => {
    const files = { 'index.tsx': STEPPED };
    const stepped = portSource(
      'body-derived-run-stepped',
      files,
      PORT_TARGET.vueSfc,
    );
    const entry = join(stepped.outDir, 'index.ts');
    const clamped: { Box: Component } = await import(/* @vite-ignore */ entry);
    const lines = ref(0);
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(clamped.Box, { lines: lines.value }) }),
    );
    await nextTick();
    lines.value = 20;
    await nextTick();

    expect(host.find(node => node.props.testID === 'lines 9')).toBeDefined();
  });

  it('follows the state and the prop', async () => {
    const name = ref('a');
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Box, { name: name.value }) }),
    );
    await nextTick();
    const view = host.find(node => node.props.testID === 'A 0');
    const shown = () => {
      const props = host.find(node => node.handle === view?.handle)?.props;
      return [props?.testID, props?.accessibilityHint];
    };

    host.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
    await nextTick();
    const pressed = shown();
    name.value = 'b';
    await nextTick();

    expect([pressed, shown()]).toEqual([
      ['A 1', 'some'],
      ['B 1', 'some'],
    ]);
  });
});
