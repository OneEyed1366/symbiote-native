// Whole-props forwarding: rest helpers, rest reads with ref, cast spreads, and effect deps
import { defineComponent, h, nextTick, ref as vueRef } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ALL_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
  PORT_TARGET.react,
] as const;

// BaseButton / Touchable: body `...rest` passed to a helper alongside shadowed `props.*` reads
const REST_PASSED_SHADOWED = [
  "import { View, type ViewProps } from 'react-native';",
  'type IExtra = { tag?: string; testID?: string };',
  'export function pickExtra(input: IExtra): { accessibilityHint?: string } {',
  '  return { accessibilityHint: `${input.tag ?? "none"}:${input.testID ?? "none"}` };',
  '}',
  'export type IButtonProps = ViewProps & {',
  '  tag?: string;',
  '  delay?: number;',
  '  onAction?: (delay: number) => void;',
  '  onLayout?: () => void;',
  '};',
  'export const ActionButton = (props: IButtonProps) => {',
  '  const delay = props.delay ?? 600;',
  '  const { onAction, ...rest } = props;',
  '  const onLayout = () => {',
  '    onAction?.(delay);',
  '    props.onLayout?.();',
  '  };',
  '  const extra = pickExtra(rest);',
  '  return <View {...rest} {...extra} onLayout={onLayout} nativeID={props.testID} />;',
  '};',
].join('\n');

// ScrollView: body `...rest` with `rest.prop` read and `ref={props.ref}`
const REST_READ_WITH_REF = [
  "import type * as React from 'react';",
  "import { View, type ViewProps } from 'react-native';",
  'export type IScrollProps = ViewProps & {',
  '  mode?: string;',
  '  fallbackHint?: string;',
  '  ref?: React.Ref<unknown>;',
  '  children?: React.ReactNode;',
  '};',
  'export const ScrollBox = (props: IScrollProps) => {',
  '  const { children, mode, ...rest } = props;',
  '  return (',
  '    <View',
  '      {...rest}',
  '      ref={props.ref}',
  '      accessibilityHint={mode === "auto" ? "auto" : rest.fallbackHint}',
  '    >',
  '      {children}',
  '    </View>',
  '  );',
  '};',
].join('\n');

// v3 GestureDetector: union props with `{...(props as Branch)}`
const CAST_SPREAD_UNION = [
  "import { View, type ViewProps } from 'react-native';",
  'export class LegacySpec {',
  '  constructor(public readonly label: string) {}',
  '}',
  'export type ILegacyProps = ViewProps & { spec: LegacySpec; legacyTag?: string };',
  'export type INativeProps = ViewProps & { spec: { value: string }; nativeTag?: string };',
  'export function LegacyHost(props: ILegacyProps) {',
  '  return <View testID="legacy" accessibilityLabel={props.spec.label} accessibilityHint={props.legacyTag} />;',
  '}',
  'export function NativeHost(props: INativeProps) {',
  '  return <View testID="native" accessibilityLabel={props.spec.value} accessibilityHint={props.nativeTag} />;',
  '}',
  'export function Detector(props: INativeProps | ILegacyProps) {',
  '  if (props.spec instanceof LegacySpec) {',
  '    return <LegacyHost {...(props as ILegacyProps)} />;',
  '  }',
  '  return <NativeHost {...(props as INativeProps)} />;',
  '}',
].join('\n');

// v2 GestureDetector: whole `props` read by name, passed to helper, and in `useEffect` deps
const WHOLE_PASSED_AND_EFFECT_DEP = [
  "import { useEffect, useRef } from 'react';",
  "import type * as React from 'react';",
  "import { View } from 'react-native';",
  'export interface IDetectorProps {',
  '  children?: React.ReactNode;',
  '  gesture: { id: string; propagated?: string };',
  '  userSelect?: string;',
  '  onSync?: (id: string, userSelect?: string) => void;',
  '}',
  'function propagateConfig(props: IDetectorProps, gesture: IDetectorProps["gesture"]) {',
  '  if (props.userSelect !== undefined) {',
  '    gesture.propagated = props.userSelect;',
  '  }',
  '}',
  'export const LegacyDetector = (props: IDetectorProps) => {',
  '  if (!props.gesture) {',
  "    throw new Error('gesture required');",
  '  }',
  '  const gestureConfig = props.gesture;',
  '  propagateConfig(props, gestureConfig);',
  '  const firstRender = useRef(true);',
  '  useEffect(() => {',
  '    if (firstRender.current) {',
  '      firstRender.current = false;',
  '    } else {',
  '      props.onSync?.(gestureConfig.id, gestureConfig.propagated);',
  '    }',
  '  }, [props]);',
  '  return <View testID="detector-wrap" accessibilityLabel={gestureConfig.id}>{props.children}</View>;',
  '};',
].join('\n');

describe.each(ALL_TARGETS)(
  'whole-props gesture-handler patterns in %s',
  target => {
    it('ports body-rest with helper call and shadowed prop reads, and passes tsc', () => {
      const ported = portSource(
        `gh-rest-passed-${target}`,
        { 'index.tsx': REST_PASSED_SHADOWED },
        target,
      );
      expect(statusOf(ported, 'ActionButton')).toBe('ported');
      if (target !== PORT_TARGET.vueTsx)
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports body-rest with rest property read and props.ref, and passes tsc', () => {
      const ported = portSource(
        `gh-rest-ref-${target}`,
        { 'index.tsx': REST_READ_WITH_REF },
        target,
      );
      expect(statusOf(ported, 'ScrollBox')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports cast JSX spreads over a union props type, and passes tsc', () => {
      const ported = portSource(
        `gh-cast-spread-${target}`,
        { 'index.tsx': CAST_SPREAD_UNION },
        target,
      );
      if (target === PORT_TARGET.angular) {
        expect(statusOf(ported, 'Detector')).toBe('ported');
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
        expect(() =>
          buildAngularPort(ported.outDir, ['index.ts'], `${ported.outDir}-aot`),
        ).not.toThrow();
        return;
      }
      expect(statusOf(ported, 'Detector')).toBe('ported');
      if (target !== PORT_TARGET.svelte)
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports whole props passed to a helper and listed in useEffect deps, and passes tsc', () => {
      const ported = portSource(
        `gh-whole-effect-${target}`,
        { 'index.tsx': WHOLE_PASSED_AND_EFFECT_DEP },
        target,
      );
      expect(statusOf(ported, 'LegacyDetector')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const ROOT_TAG = 90_680;
const host = installRecordingFabric();

describe('whole-props gesture-handler patterns at run time (vue-sfc)', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('forwards rest and extracted props to helpers and runs shadowed callbacks', async () => {
    const ported = portSource(
      'gh-rest-passed-run',
      { 'index.tsx': REST_PASSED_SHADOWED },
      PORT_TARGET.vueSfc,
    );
    const { ActionButton }: { ActionButton: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    host.reset();
    const calls: string[] = [];
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(ActionButton, {
            testID: 'btn-1',
            tag: 'primary',
            delay: 250,
            onAction: (ms: number) => calls.push(`action:${ms}`),
            onLayout: () => calls.push('layout'),
          }),
      }),
    );
    await nextTick();
    const view = host.find(node => node.props.testID === 'btn-1');
    expect(view?.props).toMatchObject({
      testID: 'btn-1',
      nativeID: 'btn-1',
      accessibilityHint: 'primary:btn-1',
    });
    host.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
    expect(calls).toEqual(['action:250', 'layout']);
  });

  it('reads rest properties alongside props.ref and reacts to updates', async () => {
    const ported = portSource(
      'gh-rest-ref-run',
      { 'index.tsx': REST_READ_WITH_REF },
      PORT_TARGET.vueSfc,
    );
    const { ScrollBox }: { ScrollBox: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    host.reset();
    const mode = vueRef<string | undefined>('manual');
    const fallbackHint = vueRef('custom-hint');
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(ScrollBox, {
            testID: 'scroll-1',
            mode: mode.value,
            fallbackHint: fallbackHint.value,
          }),
      }),
    );
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'scroll-1')?.props
        .accessibilityHint,
    ).toBe('custom-hint');

    mode.value = 'auto';
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'scroll-1')?.props
        .accessibilityHint,
    ).toBe('auto');
  });

  it('forwards read and rest props through cast JSX spreads and switches branches reactively', async () => {
    const ported = portSource(
      'gh-cast-spread-run',
      { 'index.tsx': CAST_SPREAD_UNION },
      PORT_TARGET.vueSfc,
    );
    const {
      Detector,
      LegacySpec,
    }: { Detector: Component; LegacySpec: new (label: string) => unknown } =
      await import(/* @vite-ignore */ `${ported.outDir}/index.ts`);
    host.reset();
    const isLegacy = vueRef(true);
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          isLegacy.value
            ? h(Detector, {
                spec: new LegacySpec('old-tap'),
                legacyTag: 'v2',
              })
            : h(Detector, {
                spec: { value: 'new-tap' },
                nativeTag: 'v3',
              }),
      }),
    );
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'legacy')?.props,
    ).toMatchObject({
      accessibilityLabel: 'old-tap',
      accessibilityHint: 'v2',
    });

    isLegacy.value = false;
    await nextTick();
    expect(
      host.find(node => node.props.testID === 'native')?.props,
    ).toMatchObject({
      accessibilityLabel: 'new-tap',
      accessibilityHint: 'v3',
    });
  });

  it('propagates whole props to helpers and re-runs useEffect when props change', async () => {
    const ported = portSource(
      'gh-whole-effect-run',
      { 'index.tsx': WHOLE_PASSED_AND_EFFECT_DEP },
      PORT_TARGET.vueSfc,
    );
    const { LegacyDetector }: { LegacyDetector: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    host.reset();
    const syncs: Array<[string, string | undefined]> = [];
    const gesture = vueRef<{ id: string; propagated?: string }>({ id: 'g1' });
    const userSelect = vueRef('none');
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(
            LegacyDetector,
            {
              gesture: gesture.value,
              userSelect: userSelect.value,
              onSync: (id: string, sel?: string) => syncs.push([id, sel]),
            },
            () => h('symbiote-view', { testID: 'inner-child' }),
          ),
      }),
    );
    await nextTick();
    expect(gesture.value.propagated).toBe('none');
    expect(
      host.find(node => node.props.testID === 'inner-child'),
    ).toBeDefined();
    expect(syncs).toEqual([]);

    gesture.value = { id: 'g2' };
    userSelect.value = 'text';
    await nextTick();
    expect(gesture.value.propagated).toBe('text');
    expect(syncs).toEqual([['g2', 'text']]);
  });
});
