import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('solid component type preservation', () => {
  it('combines a forwarded host ref with an animated ref', () => {
    const upstream = new URL(
      '../../../node_modules/react-native-keyboard-controller/src/components/hooks/useCombinedRef.ts',
      import.meta.url,
    );
    const ported = portSource(
      'solid-combined-animated-ref',
      {
        'useCombinedRef.ts': readFileSync(upstream, 'utf8'),
        'index.tsx': [
          'import { forwardRef } from "react";',
          'import { View } from "react-native";',
          'import { useAnimatedRef } from "react-native-reanimated";',
          'import useCombinedRef from "./useCombinedRef";',
          'export const Box = forwardRef<View>((props, ref) => {',
          '  const local = useAnimatedRef<View>();',
          '  const combined = useCombinedRef(ref, local);',
          '  return <View {...props} ref={combined} />;',
          '});',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
  it('forwards the ref to a component selected from props', () => {
    const ported = portSource(
      'solid-dynamic-component-ref',
      {
        'index.tsx': [
          'import { forwardRef, type ComponentType, type Ref } from "react";',
          'type Props = { Component: ComponentType<{ ref?: Ref<object> }> };',
          'export const Outer = forwardRef<object, Props>(({ Component }, ref) => (',
          '  <Component ref={ref} />',
          '));',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );
    expect(statusOf(ported, 'Outer')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    expect(emitted).toContain('ref=');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
  it('snapshots a defaulted prop read under a typeof guard so narrowing holds', () => {
    const ported = portSource(
      'solid-typeof-default-prop',
      {
        'index.tsx': [
          'import { View } from "react-native";',
          'type SharedFlag = { value: boolean };',
          'type Props = { freeze?: boolean | SharedFlag };',
          'export function Box({ freeze = false }: Props) {',
          '  const flag = () => (typeof freeze === "boolean" ? freeze : freeze.value);',
          '  return <View accessibilityLabel={String(flag())} />;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('passes a forwarded ref as nullable when read outside JSX', () => {
    const ported = portSource(
      'solid-forwarded-ref-nullable',
      {
        'index.tsx': [
          'import { forwardRef, type Ref } from "react";',
          'import { View } from "react-native";',
          'type Props = {',
          '  testID?: string;',
          '  otherRef: Ref<View>;',
          '  combine: (...refs: Ref<View>[]) => unknown;',
          '};',
          'export const Box = forwardRef<View, Props>(({ testID, otherRef, combine }, ref) => {',
          '  const combined = combine(ref, otherRef);',
          '  return <View ref={ref} accessibilityLabel={String(Boolean(combined))} testID={testID} />;',
          '});',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(readFileSync(join(ported.outDir, 'index.tsx'), 'utf8')).toContain(
      'props.ref ?? null',
    );
    const errors = typecheckPort(ported.outDir, PORT_TARGET.solid);
    expect(
      errors.some(error =>
        error.includes("Type 'undefined' is not assignable"),
      ),
    ).toBe(false);
  });

  it('keeps an already-declared ref member without intersecting a second host ref type', () => {
    const ported = portSource(
      'solid-declared-ref-member',
      {
        'index.tsx': [
          'import type { ComponentType, Ref } from "react";',
          'type BaseProps = { innerRef?: Ref<ComponentType<any>>; label?: string };',
          'const Inner = ({ innerRef, label }: BaseProps) => {',
          '  void innerRef;',
          '  return <>{label}</>;',
          '};',
          'export const Outer = ({',
          '  ref,',
          '  ...props',
          '}: Omit<BaseProps, "innerRef"> & { ref?: Ref<ComponentType<any>> | undefined }) => {',
          '  return <Inner innerRef={ref} {...props} />;',
          '};',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'Outer')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    expect(emitted).not.toContain('IHostInstance');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('rewrites React.PropsWithChildren to Solid JSX.Element so ViewProps children stay assignable', () => {
    const ported = portSource(
      'solid-props-with-children',
      {
        'index.tsx': [
          'import React, { forwardRef } from "react";',
          'import { View, type ViewProps } from "react-native";',
          'type StickyProps = { enabled?: boolean } & ViewProps;',
          'export const Sticky = forwardRef<View, React.PropsWithChildren<StickyProps>>(({ enabled = true, children, ...rest }, ref) => {',
          '  return <View ref={ref} accessible={enabled} {...rest}>{children}</View>;',
          '});',
          'export const Wrapper = forwardRef<View, React.PropsWithChildren<StickyProps>>(({ children, ...rest }, ref) => {',
          '  return <Sticky ref={ref} {...rest}><View>{children}</View></Sticky>;',
          '});',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'Sticky')).toBe('ported');
    expect(statusOf(ported, 'Wrapper')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    expect(emitted).not.toContain('PropsWithChildren');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
