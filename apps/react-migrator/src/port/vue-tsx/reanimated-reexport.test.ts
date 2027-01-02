import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 91_204;
const fabric = installRecordingFabric();

let recomputeStyle: (() => unknown) | undefined;

vi.mock('@symbiote-native/reanimated/vue', () => ({
  useSharedValue: <T>(initial: T) => ({ value: initial }),
  useDerivedValue: <T>(updater: () => T) => ({
    get value() {
      return updater();
    },
  }),
  useAnimatedStyle: <T>(updater: () => T) => {
    recomputeStyle = updater;
    return updater();
  },
}));

const REANIMATED = [
  'export {',
  '  useAnimatedStyle,',
  '  useDerivedValue,',
  "} from 'react-native-reanimated';",
].join('\n');

const REANIMATED_NATIVE = [
  'import {',
  '  useAnimatedStyle as useReanimatedAnimatedStyle,',
  '  useDerivedValue as useReanimatedDerivedValue,',
  "} from 'react-native-reanimated';",
  'export const useAnimatedStyle: typeof useReanimatedAnimatedStyle = (updater) =>',
  '  useReanimatedAnimatedStyle(updater);',
  'export const useDerivedValue: typeof useReanimatedDerivedValue = (updater) =>',
  '  useReanimatedDerivedValue(updater);',
].join('\n');

const AVOIDING_VIEW = [
  "import { useCallback, useMemo } from 'react';",
  "import { View } from 'react-native';",
  "import type { LayoutChangeEvent, LayoutRectangle, ViewProps } from 'react-native';",
  "import { useSharedValue } from 'react-native-reanimated';",
  "import { useAnimatedStyle, useDerivedValue } from './reanimated';",
  'const defaultLayout: LayoutRectangle = { x: 0, y: 0, width: 0, height: 0 };',
  'export function AvoidingView({ onLayout: onLayoutProps, style, keyboardHeight = 0 }: ViewProps & { keyboardHeight?: number }) {',
  '  const initialFrame = useSharedValue<LayoutRectangle | null>(null);',
  '  const frame = useDerivedValue(() => initialFrame.value || defaultLayout);',
  '  const onLayout = useCallback((e: LayoutChangeEvent) => {',
  '    onLayoutProps?.(e);',
  '    initialFrame.value = e.nativeEvent.layout;',
  '  }, [onLayoutProps]);',
  '  const animatedStyle = useAnimatedStyle(() => ({',
  '    height: Math.max(frame.value.height - keyboardHeight, 0),',
  '    top: frame.value.y,',
  '  }), [keyboardHeight]);',
  '  const combinedStyles = useMemo(() => [style, animatedStyle], [style, animatedStyle]);',
  '  return <View testID="kav" style={combinedStyles} onLayout={onLayout} />;',
  '}',
].join('\n');

afterEach(() => {
  unmount(ROOT_TAG);
  fabric.reset();
  recomputeStyle = undefined;
  vi.clearAllMocks();
});

describe('re-exported reanimated hooks in vue-tsx', () => {
  it('ports AvoidingView without double .value on LayoutRectangle or AnimatedStyleHandle', () => {
    const ported = portSource(
      'reanimated-reexport-static/vue-tsx',
      {
        'reanimated.ts': REANIMATED,
        'reanimated.native.ts': REANIMATED_NATIVE,
        'index.tsx': AVOIDING_VIEW,
      },
      PORT_TARGET.vueTsx,
    );
    const component = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    const native = readFileSync(
      join(ported.outDir, 'reanimated.native.ts'),
      'utf8',
    );

    expect(component).not.toContain('frame.value.value');
    expect(component).not.toContain('animatedStyle.value');
    expect(native).not.toContain('computed(');
    const valueErrors = typecheckPort(ported.outDir, PORT_TARGET.vueTsx).filter(
      message => message.includes("Property 'value' does not exist"),
    );
    expect(valueErrors).toEqual([]);
  });

  it('invokes onLayout callback and updates derived frame height at runtime', async () => {
    const ported = portSource(
      'reanimated-reexport-live/vue-tsx',
      {
        'reanimated.ts': REANIMATED,
        'reanimated.native.ts': REANIMATED_NATIVE,
        'index.tsx': AVOIDING_VIEW,
      },
      PORT_TARGET.vueTsx,
    );
    const mod = (await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    )) as {
      AvoidingView: Component;
    };
    const onLayoutSpy = vi.fn();
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(mod.AvoidingView, {
            keyboardHeight: 100,
            onLayout: onLayoutSpy,
          }),
      }),
    );
    await nextTick();

    const view = fabric.find(each => each.props.testID === 'kav');
    expect(view).toBeDefined();
    expect(recomputeStyle?.()).toEqual({ height: 0, top: 0 });
    const payload = { layout: { x: 10, y: 20, width: 300, height: 500 } };
    fabric.fireEvent(Object(view!.instanceHandle), 'topLayout', payload);
    await nextTick();

    expect(onLayoutSpy).toHaveBeenCalledTimes(1);
    expect(onLayoutSpy).toHaveBeenCalledWith(
      expect.objectContaining({ nativeEvent: payload }),
    );
    expect(recomputeStyle?.()).toEqual({ height: 400, top: 20 });
  });
});
