import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const LEGACY_FLAT_LIST_FIXTURE = `
  import React from 'react';
  import { FlatList as RNFlatList } from 'react-native';
  import type { FlatListProps as RNFlatListProps } from 'react-native';

  const nativeViewProps = ['enabled', 'waitFor'] as const;
  const toArray = <T,>(value: T | T[]): T[] =>
    Array.isArray(value) ? value : [value];

  export function LegacyScrollView(props: {
    enabled?: boolean;
    waitFor?: unknown;
  }) {
    return <RNFlatList data={[]} renderItem={() => null} />;
  }

  export const LegacyFlatList = <ItemT,>(
    props: Omit<RNFlatListProps<ItemT>, 'renderScrollComponent'> & {
      enabled?: boolean;
      waitFor?: unknown;
      refreshControl?: React.ReactElement;
    },
  ) => {
    const refreshControlGestureRef = React.useRef<unknown>(null);
    const { waitFor, refreshControl, ...rest } = props;
    const flatListProps: Record<string, unknown> = {};
    const scrollViewProps: Record<string, unknown> = {};
    for (const [propName, value] of Object.entries(rest)) {
      if ((nativeViewProps as readonly string[]).includes(propName)) {
        scrollViewProps[propName] = value;
      } else {
        flatListProps[propName] = value;
      }
    }
    return (
      <RNFlatList
        {...flatListProps}
        renderScrollComponent={(scrollProps) => (
          <LegacyScrollView
            {...{
              ...scrollProps,
              ...scrollViewProps,
              waitFor: [...toArray(waitFor ?? []), refreshControlGestureRef],
            }}
          />
        )}
      />
    );
  };
`;

const V3_FLAT_LIST_FIXTURE = `
  import React, { useState } from 'react';
  import { FlatList as RNFlatList } from 'react-native';
  import type { FlatListProps as RNFlatListProps } from 'react-native';

  const NativeWrapperProps = new Set(['enabled']);

  export function ScrollView(props: {
    enabled?: boolean;
    onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?: (gesture: unknown) => void;
  }) {
    return <RNFlatList data={[]} renderItem={() => null} />;
  }

  export const FlatList = <ItemT,>(
    props: Omit<RNFlatListProps<ItemT>, 'renderScrollComponent'> & {
      enabled?: boolean;
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?: (gesture: unknown) => void;
    },
  ) => {
    const { onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...rest } = props;
    const [gesture, setGesture] = useState<unknown>(null);
    const updateGesture = (next: unknown) => {
      setGesture(next);
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?.(next);
    };
    const flatListProps: Record<string, unknown> = {};
    const scrollViewProps: Record<string, unknown> = {};
    for (const [propName, value] of Object.entries(rest)) {
      if (NativeWrapperProps.has(propName)) {
        scrollViewProps[propName] = value;
      } else {
        flatListProps[propName] = value;
      }
    }
    return (
      <RNFlatList
        {...flatListProps}
        renderScrollComponent={(scrollProps) => (
          <ScrollView
            onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={updateGesture}
            {...{
              ...scrollProps,
              ...scrollViewProps,
            }}
          />
        )}
      />
    );
  };
`;

describe('Angular renderScrollComponent lowering', () => {
  it('lowers LegacyFlatList renderScrollComponent JSX to a descriptor object without retained JSX', () => {
    const ported = portSource(
      'angular-legacy-scroll-renderer',
      {
        'index.ts': "export * from './GestureComponents';",
        'GestureComponents.tsx': LEGACY_FLAT_LIST_FIXTURE,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'LegacyFlatList')).toBe('ported');
    const code = readFileSync(
      join(ported.outDir, 'GestureComponents.ts'),
      'utf8',
    );
    expect(code).not.toContain('<LegacyScrollView');
    expect(code).toMatch(
      /renderScrollComponent:\s*scrollProps\s*=>\s*\(\{\s*component:\s*LegacyScrollView,\s*props:\s*\{/,
    );
    expect(code).toMatch(
      /\.\.\.scrollProps,\s*\.\.\.scrollViewProps\(\),\s*waitFor:/,
    );
  });

  it('lowers v3 FlatList renderScrollComponent JSX preserving attribute-before-spread order', () => {
    const ported = portSource(
      'angular-v3-scroll-renderer',
      {
        'index.ts': "export * from './GestureComponents';",
        'GestureComponents.tsx': V3_FLAT_LIST_FIXTURE,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'FlatList')).toBe('ported');
    const code = readFileSync(
      join(ported.outDir, 'GestureComponents.ts'),
      'utf8',
    );
    expect(code).not.toContain('<ScrollView');
    expect(code).toMatch(
      /renderScrollComponent:\s*scrollProps\s*=>\s*\(\{\s*component:\s*ScrollView,\s*props:\s*\{\s*onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER:\s*updateGesture,\s*\.\.\.scrollProps,\s*\.\.\.scrollViewProps\(\)/,
    );
  });

  it('widens ScrollViewProps with refreshControl when a component destructures it', () => {
    const ported = portSource(
      'angular-scroll-props-refresh',
      {
        'index.ts': "export { WrappedScroll } from './WrappedScroll';",
        'WrappedScroll.tsx': `
          import * as React from 'react';
          import type { ScrollViewProps as RNScrollViewProps } from 'react-native';
          import { ScrollView as RNScrollView } from 'react-native';

          export const WrappedScroll = (props: RNScrollViewProps) => {
            const { refreshControl, ...rest } = props;
            return (
              <RNScrollView
                {...rest}
                refreshControl={
                  refreshControl
                    ? React.cloneElement(refreshControl, { ref: undefined })
                    : undefined
                }
              />
            );
          };
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'WrappedScroll')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'WrappedScroll.ts'), 'utf8');
    expect(code).toMatch(
      /type RNScrollViewProps = .* & \{\s*refreshControl\?:/,
    );
    expect(code).toMatch(
      /refreshControl\?:\s*\{\s*props:\s*object;\s*\}\s*\|\s*null;/,
    );
  });

  it('renders a module-level lazy let component tag via ngComponentOutlet instead of @Component imports', () => {
    const ported = portSource(
      'angular-lazy-module-let-tag',
      {
        'index.ts': "export { LazyDrawer } from './LazyDrawer';",
        'LazyDrawer.tsx': `
          import * as React from 'react';
          import type {
            DrawerLayoutAndroid as RNDrawerLayoutAndroid,
            DrawerLayoutAndroidProps as RNDrawerLayoutAndroidProps,
          } from 'react-native';

          let DrawerLayoutAndroidImpl: typeof RNDrawerLayoutAndroid | undefined;

          export const LazyDrawer = (
            props: React.PropsWithChildren<RNDrawerLayoutAndroidProps>,
          ) => {
            if (!DrawerLayoutAndroidImpl) {
              const { DrawerLayoutAndroid } = require('react-native') as {
                DrawerLayoutAndroid: typeof RNDrawerLayoutAndroid;
              };
              DrawerLayoutAndroidImpl = DrawerLayoutAndroid;
            }
            return <DrawerLayoutAndroidImpl {...props} />;
          };
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'LazyDrawer')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'LazyDrawer.ts'), 'utf8');
    expect(code).not.toMatch(/imports:\s*\[[^\]]*DrawerLayoutAndroidImpl/);
    expect(code).toMatch(/imports:\s*\[NgComponentOutlet\]/);
    expect(code).toContain('[ngComponentOutlet]="local.type"');
  });
});
