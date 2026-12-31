// Body destructuring (with rest) and pure local object accumulation follow reactive inputs
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ALL_TARGETS = Object.values(PORT_TARGET);
const NON_REACT_TARGETS = ALL_TARGETS.filter(t => t !== PORT_TARGET.react);

const HOOK_OPTIONS = {
  'useLabel.ts': [
    "import { useMemo } from 'react';",
    'export type Options = { inverted: boolean; prefix: string };',
    'export function useLabel(options: Options) {',
    '  const { inverted, prefix } = options;',
    '  return useMemo(() => (inverted ? `${prefix}:inv` : prefix), [inverted, prefix]);',
    '}',
  ].join('\n'),
  'index.tsx': [
    "import { View } from 'react-native';",
    "import { useLabel } from './useLabel';",
    'export function Box({ inverted, prefix }: { inverted: boolean; prefix: string }) {',
    '  const label = useLabel({ inverted, prefix });',
    '  return <View testID={label} />;',
    '}',
  ].join('\n'),
};

const REST_STRIPPED = [
  "import { View, type ViewProps } from 'react-native';",
  'type ExtraProps = ViewProps & { cancelable?: boolean; tag?: string };',
  'export function Box(props: ExtraProps) {',
  '  const { tag, ...rest } = props;',
  '  const { cancelable, ...remainingProps } = rest;',
  '  return <View testID={tag} {...remainingProps} />;',
  '}',
].join('\n');

const REST_USED_AND_FORWARDED = [
  "import { View } from 'react-native';",
  'export function Box({ source }: { source: { uri: string; hint: string } }) {',
  '  const { uri, ...others } = source;',
  '  return <View testID={uri} accessibilityHint={others.hint} />;',
  '}',
].join('\n');

const OBJECT_PARTITION_PROP = [
  "import { View } from 'react-native';",
  "const SCROLL_KEYS: readonly string[] = ['accessibilityHint'];",
  'export function Box({ label, extra }: { label: string; extra: Record<string, unknown> }) {',
  '  const listProps: Record<string, unknown> = {};',
  '  const scrollProps: Record<string, unknown> = {};',
  '  for (const [key, value] of Object.entries(extra)) {',
  '    if (SCROLL_KEYS.includes(key)) {',
  '      scrollProps[key] = value;',
  '    } else {',
  '      listProps[key] = value;',
  '    }',
  '  }',
  '  return (',
  '    <View testID={label} {...listProps}>',
  '      <View testID="inner" {...scrollProps} />',
  '    </View>',
  '  );',
  '}',
].join('\n');

const OBJECT_PARTITION = [
  "import { View, type ViewProps } from 'react-native';",
  "const SCROLL_KEYS: readonly string[] = ['accessibilityHint'];",
  'export function Box(props: ViewProps & { label: string }) {',
  '  const { label, ...rest } = props;',
  '  const listProps: Record<string, unknown> = {};',
  '  const scrollProps: Record<string, unknown> = {};',
  '  for (const [key, value] of Object.entries(rest)) {',
  '    if (SCROLL_KEYS.includes(key)) {',
  '      scrollProps[key] = value;',
  '    } else {',
  '      listProps[key] = value;',
  '    }',
  '  }',
  '  return (',
  '    <View testID={label} {...listProps}>',
  '      <View testID="inner" {...scrollProps} />',
  '    </View>',
  '  );',
  '}',
].join('\n');

const JSX_MULTI_LET = [
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function Toolbar({ show }: { show: boolean }) {',
  '  let backgroundElement: ReactNode = null;',
  '  let doneElement: ReactNode = null;',
  '  if (show) {',
  '    backgroundElement = <View testID="bg" />;',
  '    doneElement = <View testID="done" />;',
  '  } else {',
  '    backgroundElement = null;',
  '    doneElement = null;',
  '  }',
  '  return <View>{backgroundElement}{doneElement}</View>;',
  '}',
].join('\n');

const LATER_MUTATED_OBJECT = [
  "import { View } from 'react-native';",
  'export function Box({ a, b }: { a: string; b: string }) {',
  '  const bag: Record<string, string> = {};',
  '  if (a) bag.a = a;',
  '  const marker = a.length;',
  '  if (b) bag.b = b;',
  '  return <View testID={`${bag.a ?? ""}:${bag.b ?? ""}:${marker}`} />;',
  '}',
].join('\n');

describe.each(ALL_TARGETS)(
  'destructured options, rest, and object partitioning in a %s port',
  target => {
    it('ports and typechecks a hook destructuring a reactive options object', () => {
      const ported = portSource(
        `body-derived-hook-options-${target}`,
        HOOK_OPTIONS,
        target,
      );

      expect(statusOf(ported, 'useLabel')).toBe('ported');
      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports rest-stripping destructuring from component rest props', () => {
      const ported = portSource(
        `body-derived-rest-stripped-${target}`,
        { 'index.tsx': REST_STRIPPED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      // Angular's prop-signals emits an unused local signal for stripped props
      if (target !== PORT_TARGET.angular) {
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
      }
    });

    it('ports and typechecks destructuring that uses both named fields and rest', () => {
      const ported = portSource(
        `body-derived-rest-used-${target}`,
        { 'index.tsx': REST_USED_AND_FORWARDED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports and typechecks a pure loop partitioning a prop object into local objects', () => {
      const ported = portSource(
        `body-derived-object-partition-prop-${target}`,
        { 'index.tsx': OBJECT_PARTITION_PROP },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports a pure loop partitioning rest props into local objects', () => {
      const ported = portSource(
        `body-derived-object-partition-${target}`,
        { 'index.tsx': OBJECT_PARTITION },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      // vue-tsx only binds `rest` from `attrs` when `rest` is spread in JSX
      if (target !== PORT_TARGET.vueTsx) {
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
      }
    });
  },
);

describe.each(NON_REACT_TARGETS)(
  'unsafe body assignments stay refused in a %s port',
  target => {
    it('refuses multi-let JSX assignment across branches', () => {
      const ported = portSource(
        `body-derived-jsx-multi-let-${target}`,
        { 'index.tsx': JSX_MULTI_LET },
        target,
      );

      expect(statusOf(ported, 'Toolbar')).toContain(
        'backgroundElement is assigned in the body',
      );
    });

    it('refuses a local object mutated again after intervening statements', () => {
      const ported = portSource(
        `body-derived-later-mutated-${target}`,
        { 'index.tsx': LATER_MUTATED_OBJECT },
        target,
      );

      expect(statusOf(ported, 'Box')).toContain('bag is assigned in the body');
    });
  },
);

const ROOT_TAG = 90_680;
const host = installRecordingFabric();

describe('destructured options, rest, and object partitioning at run time (vue-sfc)', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    host.reset();
  });

  it('reactively updates when a hook options object changes', async () => {
    const ported = portSource(
      'body-derived-rt-hook-options',
      HOOK_OPTIONS,
      PORT_TARGET.vueSfc,
    );
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const inverted = ref(false);
    const prefix = ref('chat');

    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(Box, { inverted: inverted.value, prefix: prefix.value }),
      }),
    );
    await nextTick();
    expect(host.find(node => node.props.testID === 'chat')).toBeDefined();

    inverted.value = true;
    prefix.value = 'room';
    await nextTick();
    expect(host.find(node => node.props.testID === 'room:inv')).toBeDefined();
  });

  it('reactively updates named fields and rest when the source prop changes', async () => {
    const ported = portSource(
      'body-derived-rt-rest-used',
      { 'index.tsx': REST_USED_AND_FORWARDED },
      PORT_TARGET.vueSfc,
    );
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const source = ref({ uri: 'first', hint: 'one' });

    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(Box, { source: source.value }) }),
    );
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'first')?.props.accessibilityHint,
    ).toBe('one');

    source.value = { uri: 'second', hint: 'two' };
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'second')?.props
        .accessibilityHint,
    ).toBe('two');
  });

  it('strips omitted rest props and reactively forwards remaining props', async () => {
    const ported = portSource(
      'body-derived-rt-rest-stripped',
      { 'index.tsx': REST_STRIPPED },
      PORT_TARGET.vueSfc,
    );
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const hint = ref('initial');

    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(Box, {
            tag: 'stripped-box',
            cancelable: true,
            accessibilityHint: hint.value,
          }),
      }),
    );
    await nextTick();
    const first = host.find(node => node.props.testID === 'stripped-box');
    expect(first?.props.accessibilityHint).toBe('initial');
    expect(first?.props.cancelable).toBeUndefined();

    hint.value = 'updated';
    await nextTick();
    const next = host.find(node => node.props.testID === 'stripped-box');
    expect(next?.props.accessibilityHint).toBe('updated');
    expect(next?.props.cancelable).toBeUndefined();
  });

  it('reactively updates partitioned local objects when rest props change', async () => {
    const ported = portSource(
      'body-derived-rt-object-partition',
      { 'index.tsx': OBJECT_PARTITION },
      PORT_TARGET.vueSfc,
    );
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const hint = ref('scroll-a');
    const role = ref('button');

    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(Box, {
            label: 'outer',
            accessibilityHint: hint.value,
            accessibilityRole: role.value,
          }),
      }),
    );
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'inner')?.props.accessibilityHint,
    ).toBe('scroll-a');
    expect(
      host.find(node => node.props.testID === 'outer')?.props.accessibilityRole,
    ).toBe('button');

    hint.value = 'scroll-b';
    role.value = 'link';
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'inner')?.props.accessibilityHint,
    ).toBe('scroll-b');
    expect(
      host.find(node => node.props.testID === 'outer')?.props.accessibilityRole,
    ).toBe('link');
  });
});
