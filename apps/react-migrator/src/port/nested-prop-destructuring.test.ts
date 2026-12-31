import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component as VueComponent } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mount as mountAngular,
  registerComposedComponent,
  unmount as unmountAngular,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount as mountVue, unmount as unmountVue } from '@symbiote-native/vue';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

type IOffset = { closed?: number; opened?: number };

// Mirrors `KeyboardStickyView`: nested defaults, rest spread, `forwardRef` and shadowed `offset`
export const STICKY_VIEW = [
  "import React, { forwardRef, useMemo } from 'react';",
  "import { View, type ViewProps } from 'react-native';",
  'export type StickyProps = {',
  '  offset?: { closed?: number; opened?: number };',
  '  enabled?: boolean;',
  '} & ViewProps;',
  'export const StickyView = forwardRef<React.ComponentRef<typeof View>, StickyProps>(',
  '  ({ children, offset: { closed = 0, opened = 0 } = {}, style, enabled = true, ...props }, ref) => {',
  '    const label = useMemo(() => {',
  '      const offset = closed + opened;',
  '      return enabled ? `${closed}:${opened}:${offset}` : `off:${closed}`;',
  '    }, [closed, opened, enabled]);',
  '    return (',
  '      <View ref={ref} testID="sticky" accessibilityLabel={label} style={style} {...props}>',
  '        {children}',
  '      </View>',
  '    );',
  '  },',
  ');',
].join('\n');

const NESTED_SHAPES = [
  "import { View } from 'react-native';",
  'export type DeepProps = {',
  '  config?: { label?: string; inner?: { step?: number } };',
  '  range?: [number?, number?];',
  '  requiredBox: { tag: string };',
  '};',
  'export function Deep({',
  "  config: { label: text = 'idle', inner: { step = 1 } = {} } = {},",
  '  range: [min = 0, max = 10] = [],',
  '  requiredBox: { tag },',
  '}: DeepProps) {',
  '  return <View testID={tag} accessibilityLabel={`${text}:${step}:${min}-${max}`} />;',
  '}',
].join('\n');

const WHOLE_PROPS_NESTED = [
  "import { View } from 'react-native';",
  'export type BoxProps = { offset?: { closed?: number; opened?: number } };',
  'export function Box(props: BoxProps) {',
  '  const { offset: { closed = 0, opened = 0 } = {} } = props;',
  '  return <View testID="box" accessibilityLabel={`${closed}:${opened}`} />;',
  '}',
].join('\n');

const EXPRESSION_BODY = [
  'export type BadgeProps = { offset?: { closed?: number } };',
  'export const Badge = ({ offset: { closed = 0 } = {} }: BadgeProps) => (',
  '  <View testID="badge" accessibilityLabel={String(closed)} />',
  ');',
].join('\n');

const DESTRUCTURED_CHILDREN = [
  "import { View } from 'react-native';",
  'export function Bad({ children: { a } }: { children: { a: string } }) {',
  '  return <View testID={a} />;',
  '}',
].join('\n');

const ALL_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
  PORT_TARGET.react,
];

const NON_REACT_TARGETS = ALL_TARGETS.filter(
  target => target !== PORT_TARGET.react,
);

const fabric = installRecordingFabric();
const VUE_ROOT = 90_841;
const ANGULAR_ROOT = 90_842;

const labelOf = (testID: string): unknown =>
  fabric.find(node => node.props.testID === testID)?.props.accessibilityLabel;

describe.each(ALL_TARGETS)('nested prop destructuring in %s ports', target => {
  it('ports and typechecks forwardRef component with nested defaulted props and rest spread', () => {
    const result = portSource(
      `nested-props-sticky/${target}`,
      { 'index.tsx': STICKY_VIEW },
      target,
    );
    if (target !== PORT_TARGET.react) {
      expect(statusOf(result, 'StickyView')).toBe('ported');
    }
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  });

  it('ports and typechecks deeply nested objects, renamed fields, arrays, and required nested props', () => {
    const result = portSource(
      `nested-props-deep/${target}`,
      { 'index.tsx': NESTED_SHAPES },
      target,
    );
    if (target !== PORT_TARGET.react) {
      expect(statusOf(result, 'Deep')).toBe('ported');
    }
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  });

  it('ports and typechecks nested destructuring lifted from whole props and expression-bodied arrows', () => {
    const result = portSource(
      `nested-props-whole-expr/${target}`,
      { 'index.tsx': `${WHOLE_PROPS_NESTED}\n${EXPRESSION_BODY}` },
      target,
    );
    if (target !== PORT_TARGET.react) {
      expect(statusOf(result, 'Box')).toBe('ported');
      expect(statusOf(result, 'Badge')).toBe('ported');
    }
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  });
});

describe.each(NON_REACT_TARGETS)(
  'refusal for destructured special props in %s',
  target => {
    it('still refuses when children is destructured further', () => {
      const result = portSource(
        `nested-props-bad-children/${target}`,
        { 'index.tsx': DESTRUCTURED_CHILDREN },
        target,
      );
      expect(statusOf(result, 'Bad')).toBe(
        'prop children destructured further',
      );
    });
  },
);

describe('nested prop destructuring reactivity at run time', () => {
  afterEach(() => {
    unmountVue(VUE_ROOT);
    unmountAngular(ANGULAR_ROOT);
    fabric.reset();
  });

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'reacts to outer prop object changes and undefined fallback in %s',
    async target => {
      const result = portSource(
        `nested-props-runtime/${target}`,
        { 'index.tsx': STICKY_VIEW },
        target,
      );
      const { StickyView }: { StickyView: VueComponent } = await import(
        /* @vite-ignore */ join(result.outDir, result.entryOut)
      );
      const offset = ref<IOffset | undefined>(undefined);
      const enabled = ref(true);
      const Parent = defineComponent({
        setup: () => () =>
          h(StickyView, { offset: offset.value, enabled: enabled.value }),
      });

      mountVue(VUE_ROOT, Parent);
      await nextTick();
      expect(labelOf('sticky')).toBe('0:0:0');

      offset.value = { closed: 5, opened: 20 };
      await nextTick();
      expect(labelOf('sticky')).toBe('5:20:25');

      offset.value = { closed: 12 };
      await nextTick();
      expect(labelOf('sticky')).toBe('12:0:12');

      enabled.value = false;
      await nextTick();
      expect(labelOf('sticky')).toBe('off:12');

      offset.value = undefined;
      enabled.value = true;
      await nextTick();
      expect(labelOf('sticky')).toBe('0:0:0');
    },
  );

  it('reacts to outer prop object changes and undefined fallback in angular', async () => {
    const result = portSource(
      'nested-props-runtime/angular',
      { 'index.tsx': STICKY_VIEW },
      PORT_TARGET.angular,
    );
    expect(statusOf(result, 'StickyView')).toBe('ported');
    const dir = `${result.outDir}-aot`;
    buildAngularPort(result.outDir, ['index.ts'], dir);
    const { StickyView } = await import(/* @vite-ignore */ `${dir}/index.js`);

    const offset = signal<IOffset | undefined>(undefined);
    const enabled = signal(true);

    @Component({
      selector: 'sticky-parent',
      standalone: true,
      imports: [StickyView],
      template: '<StickyView [offset]="offset()" [enabled]="enabled()" />',
    })
    class Parent {
      readonly offset = offset;
      readonly enabled = enabled;
    }

    registerComposedComponent('sticky-parent');
    const live = createLiveTree(fabric);
    const liveLabel = () =>
      live.findLive(live.appRoot(), node => node.props.testID === 'sticky')
        ?.props.accessibilityLabel;

    mountAngular(ANGULAR_ROOT, Parent);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(liveLabel()).toBe('0:0:0');

    offset.set({ closed: 5, opened: 20 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(liveLabel()).toBe('5:20:25');

    offset.set({ closed: 12 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(liveLabel()).toBe('12:0:12');

    offset.set(undefined);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(liveLabel()).toBe('0:0:0');
  });
});
