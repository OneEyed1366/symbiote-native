import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET, type IPortTarget } from './targets';

const ALL_TARGETS = Object.values(PORT_TARGET);
const NON_REACT = ALL_TARGETS.filter(target => target !== PORT_TARGET.react);

const WIDGET_SOURCES = {
  'specs/WidgetNativeComponent.ts': [
    "import type { HostComponent, ViewProps } from 'react-native';",
    "import { requireNativeComponent } from 'react-native';",
    "import type { DirectEventHandler } from 'react-native/Libraries/Types/CodegenTypes';",
    'export interface WidgetNativeProps extends ViewProps {',
    '  label?: string;',
    '  onPing?: DirectEventHandler<{ value: string }>;',
    '}',
    "export default requireNativeComponent<WidgetNativeProps>('RCTWidget') as HostComponent<WidgetNativeProps>;",
  ].join('\n'),
  'Widget.tsx': [
    "import React, { forwardRef, useRef } from 'react';",
    "import type { ElementRef } from 'react';",
    "import { View } from 'react-native';",
    "import NativeWidget from './specs/WidgetNativeComponent';",
    'export type WidgetProps = { label?: string };',
    'export type WidgetHandle = ElementRef<typeof View>;',
    'const Widget = forwardRef<WidgetHandle, WidgetProps>((props, ref) => {',
    '  const innerRef = useRef<ElementRef<typeof NativeWidget>>(null);',
    '  const touch = () => { innerRef.current?.setNativeProps({ label: "touched" }); };',
    '  return (',
    '    <View ref={ref} onTouchEnd={touch}>',
    '      <NativeWidget ref={innerRef} label={props.label} onPing={e => e.nativeEvent.value} />',
    '    </View>',
    '  );',
    '});',
    'export default Widget;',
  ].join('\n'),
  'index.ts': "export { default as Widget } from './Widget';\n",
};

describe.each(ALL_TARGETS)(
  'requireNativeComponent view with an inner ref in %s',
  target => {
    it('ports the view as a native tag keeping the inner ref and types cleanly', () => {
      const ported = portSource(
        `require-widget/${target}`,
        WIDGET_SOURCES,
        target,
      );
      expect(statusOf(ported, 'Widget')).toBe('ported');
      expect(
        ported.entries.filter(entry => entry.status === 'refused'),
      ).toEqual([]);
      expect(
        typecheckPort(
          ported.outDir,
          target,
          {},
          { platform: 'ios', entry: ported.entryOut },
        ),
      ).toEqual([]);
      const emittedNames: Record<IPortTarget, string> = {
        [PORT_TARGET.vueSfc]: 'Widget.vue',
        [PORT_TARGET.vueTsx]: 'Widget.tsx',
        [PORT_TARGET.solid]: 'Widget.tsx',
        [PORT_TARGET.svelte]: 'Widget.svelte',
        [PORT_TARGET.angular]: 'Widget.ts',
        [PORT_TARGET.react]: 'Widget.tsx',
      };
      const emittedFile = emittedNames[target];
      const emitted = readFileSync(join(ported.outDir, emittedFile), 'utf8');
      expect(emitted).toContain('innerRef');
    });
  },
);

describe.each(ALL_TARGETS)(
  'Image JSX tag beside Image statics in %s',
  target => {
    it('renders the image tag and types resolveAssetSource result', () => {
      const sources = {
        'index.tsx': [
          "import { Image } from 'react-native';",
          'export function resolveUri(source: number): string | undefined {',
          '  const resolved = Image.resolveAssetSource(source);',
          '  if (resolved) return resolved.uri;',
          '  return undefined;',
          '}',
          'export const Picture = () => <Image source={{ uri: "https://example.com/a.png" }} />;',
        ].join('\n'),
      };
      const ported = portSource(`image-tag/${target}`, sources, target, {
        entryFile: 'index.tsx',
      });
      expect(statusOf(ported, 'Picture')).toBe('ported');
      expect(
        typecheckPort(
          ported.outDir,
          target,
          {},
          { platform: 'ios', entry: ported.entryOut },
        ),
      ).toEqual([]);
    });
  },
);

describe.each([
  PORT_TARGET.react,
  PORT_TARGET.vueSfc,
  PORT_TARGET.svelte,
] as IPortTarget[])('explicit barrel export beside export * in %s', target => {
  it('lets the explicit export shadow the star-exported name without duplicates', () => {
    const sources = {
      'types/FirstTrack.ts':
        "enum TrackType { VTT = 'vtt' }\nexport default TrackType;\n",
      'types/Other.ts': [
        "export enum TrackType { SUB = 'sub' }",
        "export enum TrackTypeOther { A = 'a' }",
      ].join('\n'),
      'types/index.ts': [
        "export { default as TrackType } from './FirstTrack';",
        "export * from './Other';",
      ].join('\n'),
      'index.ts': "export * from './types';\n",
    };
    const ported = portSource(`barrel-shadow/${target}`, sources, target, {
      entry: 'index.ts',
    });
    expect(
      typecheckPort(
        ported.outDir,
        target,
        {},
        { platform: 'ios', entry: 'index.ts' },
      ),
    ).toEqual([]);
  });
});

describe.each(NON_REACT)(
  'React.FC passthrough fallback with children in %s',
  target => {
    it('keeps destructured children typed on the non-React component value', () => {
      const sources = {
        'index.ts': [
          "import { Platform, type ViewProps } from 'react-native';",
          "import type React from 'react';",
          "import type { PropsWithChildren } from 'react';",
          'type BoxProps = PropsWithChildren<{ enabled?: boolean }> & ViewProps;',
          'type AreaProps = { size?: number } & ViewProps;',
          'export const Box: React.FC<BoxProps> = Platform.OS === "ios" ? ({ children }: BoxProps) => children : ({ children }: BoxProps) => children;',
          'export const Area: React.FC<AreaProps> = Platform.OS === "ios" ? ({ children }: AreaProps) => children : ({ children }: AreaProps) => children;',
        ].join('\n'),
      };
      const ported = portSource(`fc-children/${target}`, sources, target, {
        entry: 'index.ts',
      });
      expect(
        typecheckPort(
          ported.outDir,
          target,
          {},
          { platform: 'ios', entry: 'index.ts' },
        ),
      ).toEqual([]);
    });
  },
);

describe.each(NON_REACT)('reanimated hook wrapper arity in %s', target => {
  it('keeps parameters optional after the updater parameter', () => {
    const sources = {
      'index.ts': [
        "import { useAnimatedProps as useReanimatedAnimatedProps } from 'react-native-reanimated';",
        'export const useAnimatedProps: typeof useReanimatedAnimatedProps = (updater, _dependencies, adapters, isAnimatedProps) =>',
        '  useReanimatedAnimatedProps(updater, undefined, adapters, isAnimatedProps);',
        'export const useStyleProps = () => useAnimatedProps(() => ({ opacity: 1 }), []);',
      ].join('\n'),
    };
    const ported = portSource(`animated-props/${target}`, sources, target, {
      entry: 'index.ts',
    });
    expect(
      typecheckPort(
        ported.outDir,
        target,
        {},
        { platform: 'ios', entry: 'index.ts' },
      ),
    ).toEqual([]);
  });
});
