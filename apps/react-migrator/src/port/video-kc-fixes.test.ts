import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET, type IPortTarget } from './targets';

describe.each([PORT_TARGET.vueTsx, PORT_TARGET.solid] as IPortTarget[])(
  'derived guards and memo-initialized state in %s',
  target => {
    it('keeps narrowing and initial boolean values, typing cleanly', () => {
      const sources = {
        'index.tsx': [
          "import { useCallback, useMemo, useState } from 'react';",
          "import { View } from 'react-native';",
          'type Drm = { getLicense?: (token: string) => string };',
          'type Poster = string | { source?: { uri: string }; resizeMode?: string };',
          'type Props = { poster?: Poster; drm?: Drm; source?: { drm?: Drm } };',
          'export function Box({ poster, drm, source }: Props) {',
          '  const sourceObject = useMemo(() => source, [source]);',
          '  const selectedDrm = sourceObject?.drm || drm;',
          '  const usingExternal = selectedDrm?.getLicense instanceof Function;',
          '  const getLicense = useCallback(() => {',
          '    if (!usingExternal) return undefined;',
          "    return selectedDrm.getLicense('token');",
          '  }, [selectedDrm, usingExternal]);',
          "  const isPosterDeprecated = typeof poster === 'string';",
          '  const hasPoster = useMemo(() => Boolean(poster), [poster]);',
          '  const [showPoster, setShowPoster] = useState(hasPoster);',
          '  const renderPoster = useCallback(() => {',
          '    if (!showPoster) return null;',
          '    if (!isPosterDeprecated && poster?.resizeMode) return poster.resizeMode;',
          '    if (!isPosterDeprecated && poster?.source) return poster.source.uri;',
          '    return isPosterDeprecated ? poster : undefined;',
          '  }, [showPoster, isPosterDeprecated, poster]);',
          '  return <View onTouchEnd={() => { setShowPoster(true); getLicense(); }}>{renderPoster()}</View>;',
          '}',
        ].join('\n'),
      };
      const ported = portSource(`derived-guards/${target}`, sources, target, {
        entryFile: 'index.tsx',
      });
      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(
        typecheckPort(
          ported.outDir,
          target,
          {},
          { platform: 'ios', entry: 'index.tsx' },
        ),
      ).toEqual([]);
    });
  },
);

describe.each([PORT_TARGET.vueTsx, PORT_TARGET.svelte] as IPortTarget[])(
  'Component instance type arg count in %s',
  target => {
    it('drops the third React.Component argument for PortedComponent', () => {
      const sources = {
        'index.ts': [
          "import { findNodeHandle } from 'react-native';",
          "import type { Component, ComponentClass, RefObject } from 'react';",
          'export function getReactTag(ref: RefObject<Component<unknown, unknown, unknown> | ComponentClass<unknown, unknown> | null>): number {',
          '  if (!ref.current) throw new Error("not mounted");',
          '  return findNodeHandle(ref.current) ?? 0;',
          '}',
        ].join('\n'),
      };
      const ported = portSource(`component-args/${target}`, sources, target, {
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

describe.each([
  PORT_TARGET.react,
  PORT_TARGET.solid,
  PORT_TARGET.vueTsx,
] as IPortTarget[])('Image style prop typing in %s', target => {
  it('types ImageStyle with the adapter image style surface', () => {
    const sources = {
      'index.tsx': [
        "import { Image } from 'react-native';",
        "import type { ImageStyle, StyleProp } from 'react-native';",
        'export function Picture({ style }: { style: StyleProp<ImageStyle> }) {',
        '  return <Image style={style} source={{ uri: "https://example.com/a.png" }} />;',
        '}',
      ].join('\n'),
    };
    const ported = portSource(`image-style/${target}`, sources, target, {
      entryFile: 'index.tsx',
    });
    expect(statusOf(ported, 'Picture')).toBe('ported');
    expect(
      typecheckPort(
        ported.outDir,
        target,
        {},
        { platform: 'ios', entry: 'index.tsx' },
      ),
    ).toEqual([]);
  });
});

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte] as IPortTarget[])(
  'local useCallback JSX render helper in %s SFC',
  target => {
    it('draws the helper result in the template and types cleanly', () => {
      const sources = {
        'index.tsx': [
          "import { useCallback } from 'react';",
          "import { Image, View } from 'react-native';",
          'export function PosterBox({ flag, uri }: { flag?: boolean; uri?: string }) {',
          '  const renderPoster = useCallback(() => {',
          '    if (!flag) return null;',
          '    return <View testID="poster"><Image source={{ uri: uri ?? "a" }} /></View>;',
          '  }, [flag, uri]);',
          '  return <View><View testID="base" />{renderPoster()}</View>;',
          '}',
        ].join('\n'),
      };
      const ported = portSource(
        `local-render-helper/${target}`,
        sources,
        target,
        {
          entryFile: 'index.tsx',
        },
      );
      expect(statusOf(ported, 'PosterBox')).toBe('ported');
      const file =
        target === PORT_TARGET.vueSfc ? 'PosterBox.vue' : 'PosterBox.svelte';
      const code = readFileSync(join(ported.outDir, file), 'utf8');
      expect(code).not.toContain('{{ renderPoster() }}');
      expect(code).not.toMatch(/^\s*\{renderPoster\(\)\}/mu);
      expect(code).toMatch(/<DrawNode[^\n]*renderPoster\(\)/u);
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

describe('local render helper as a JSX child in angular', () => {
  it('draws through the value outlet and types cleanly', () => {
    const sources = {
      'index.tsx': [
        "import { useCallback } from 'react';",
        "import { View } from 'react-native';",
        'export function PosterBox({ flag }: { flag?: boolean }) {',
        '  const renderPoster = useCallback(() => {',
        '    if (!flag) return null;',
        '    return <View testID="poster" />;',
        '  }, [flag]);',
        '  return <View><View testID="base" />{renderPoster()}</View>;',
        '}',
      ].join('\n'),
    };
    const ported = portSource(
      'local-render-helper/angular',
      sources,
      PORT_TARGET.angular,
      {
        entryFile: 'index.tsx',
      },
    );
    expect(statusOf(ported, 'PosterBox')).toBe('ported');
    expect(
      typecheckPort(
        ported.outDir,
        PORT_TARGET.angular,
        {},
        { platform: 'ios', entry: 'index.ts' },
      ),
    ).toEqual([]);
  });
});

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.solid,
  PORT_TARGET.react,
] as IPortTarget[])(
  'native spec default behind a narrower FC type in %s',
  target => {
    it('includes the codegen props in the binding type', () => {
      const sources = {
        'specs/WidgetNativeComponent.ts': [
          "import type { HostComponent, ViewProps } from 'react-native';",
          "import { requireNativeComponent } from 'react-native';",
          'export interface NativeProps extends ViewProps { extraFlag?: boolean }',
          "export default requireNativeComponent<NativeProps>('Widget') as HostComponent<NativeProps>;",
        ].join('\n'),
        'bindings.ts': [
          "import type React from 'react';",
          "import type { ViewProps } from 'react-native';",
          "export const Bound: React.FC<ViewProps> = require('./specs/WidgetNativeComponent').default;",
        ].join('\n'),
        'check.ts': [
          "import { Bound } from './bindings';",
          'type PropsOf<T> = T extends (props: infer P, ...rest: any[]) => any ? P : never;',
          'export function readExtra(props: PropsOf<typeof Bound>) { return props.extraFlag; }',
        ].join('\n'),
        'index.ts': "export { readExtra } from './check';\n",
      };
      const ported = portSource(
        `spec-binding-props/${target}`,
        sources,
        target,
        {
          entry: 'index.ts',
        },
      );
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
