import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
  import type { LayoutChangeEvent as Change, ViewProps } from 'react-native';
  type Props = { onLayout?: (event: Change) => void };
  export interface Combined extends Props, ViewProps {}
  export const measure = (e: Change): number[] => [
    e.nativeEvent.layout.width, e.nativeEvent.layout.height,
    e.nativeEvent.layout.x, e.nativeEvent.layout.y,
  ];
  export const sameLayout = (e: Change): boolean =>
    e.nativeEvent.layout === e.nativeEvent.layout;
  export const writeLayout = (e: Change, next: Record<string, unknown>): void => {
    e.nativeEvent.layout = next;
  };
  export const writeWidth = (e: Change, width: number): void => {
    e.nativeEvent.layout.width = width;
  };
  export const readRaw = (e: Change): unknown => e.nativeEvent.layout;
  export const view: ViewProps = { onLayout: measure };
`;

const declarationOnly = `
  import type { LayoutChangeEvent } from 'react-native';
  export type LottieViewProps = { onLayout?: (event: LayoutChangeEvent) => void };
`;

it.each(Object.values(PORT_TARGET))(
  '%s reads layout coordinates and keeps the handler assignable to View',
  target => {
    const port = portSource(
      `layout-event-${target}`,
      { 'index.ts': source },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  '%s types and narrows a layout rectangle in a callback typed through ViewProps',
  target => {
    const port = portSource(
      `layout-contextual-callback-${target}`,
      {
        'index.tsx': `
      import { useCallback as memo } from 'react';
      import { View, type ViewProps as Props, type LayoutRectangle } from 'react-native';
      export function Frame({
        measure,
        onLayout: onLayoutProp,
      }: {
        measure: (rect: LayoutRectangle) => void;
        onLayout?: Props['onLayout'];
      }) {
        const read = memo<NonNullable<Props['onLayout']>>(event => {
          onLayoutProp?.(event);
          const rect = event.nativeEvent.layout;
          measure({ ...rect, x: 0 });
          measure(rect);
        }, [measure, onLayoutProp]);
        return <View onLayout={read} />;
      }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  '%s preserves parameter typing for react-native LayoutRectangle',
  target => {
    const port = portSource(
      `layout-rectangle-param-${target}`,
      {
        'index.tsx': `
      import { useCallback } from 'react';
      import { View, type LayoutRectangle as Rect } from 'react-native';
      export function Frame({
        save,
      }: {
        save: (rect: { x: number; y: number; width: number; height: number }) => void;
      }) {
        const onLayoutWorklet = useCallback((layout: Rect) => {
          save(layout);
        }, [save]);
        return <View onLayout={() => onLayoutWorklet({ x: 0, y: 0, width: 1, height: 1 })} />;
      }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('does not rewrite a LayoutRectangle type imported from an unrelated module', () => {
  const port = portSource(
    'layout-rectangle-unrelated-module',
    {
      'geometry.ts': `export type LayoutRectangle = { tag: string };`,
      'index.tsx': `
      import { useCallback } from 'react';
      import { View } from 'react-native';
      import type { LayoutRectangle } from './geometry';
      export function Frame({ save }: { save: (rect: LayoutRectangle) => void }) {
        const onCustomLayout = useCallback((layout: LayoutRectangle) => {
          save(layout);
        }, [save]);
        return <View onLayout={() => onCustomLayout({ tag: 'box' })} />;
      }`,
    },
    PORT_TARGET.vueSfc,
  );
  const sfc = readFileSync(join(port.outDir, 'Frame.vue'), 'utf8');
  expect(sfc).toContain('(layout: LayoutRectangle)');
  expect(sfc).not.toContain('width: number');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it.each(Object.values(PORT_TARGET))(
  '%s keeps forwarded onLayout assignable through ScrollViewProps',
  target => {
    const port = portSource(
      `layout-scrollview-props-${target}`,
      {
        'types.ts': `
          import type { ScrollViewProps } from 'react-native';
          export type FrameProps = { label?: string } & ScrollViewProps;
        `,
        'index.tsx': `
          import { useCallback } from 'react';
          import { ScrollView, type LayoutChangeEvent } from 'react-native';
          import type { FrameProps } from './types';
          export function Frame({ onLayout: onLayoutProp }: FrameProps) {
            const onLayout = useCallback((e: LayoutChangeEvent) => {
              onLayoutProp?.(e);
            }, [onLayoutProp]);
            return <ScrollView onLayout={onLayout} />;
          }
        `,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('keeps declaration-only layout types free of runtime helpers', () => {
  const port = portSource(
    'layout-event-lottie-types',
    { 'index.ts': declarationOnly },
    PORT_TARGET.react,
  );
  const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  expect(emitted).not.toContain('readLayout');
});

it('preserves layout object identity, extra properties, writes, and avoids new runtime throws', async () => {
  const port = portSource(
    'layout-event-runtime',
    { 'index.ts': source },
    PORT_TARGET.react,
  );
  const mod = (await import(
    /* @vite-ignore */ pathToFileURL(join(port.outDir, 'index.ts')).href
  )) as {
    measure: (event: { nativeEvent: Record<string, unknown> }) => number[];
    sameLayout: (event: { nativeEvent: Record<string, unknown> }) => boolean;
    writeLayout: (
      event: { nativeEvent: Record<string, unknown> },
      next: Record<string, unknown>,
    ) => void;
    writeWidth: (
      event: { nativeEvent: Record<string, unknown> },
      width: number,
    ) => void;
    readRaw: (event: { nativeEvent: Record<string, unknown> }) => unknown;
  };
  const layout = { x: 1, y: 2, width: 30, height: 40, extra: 'kept' };
  const event = { nativeEvent: { layout } };

  expect(mod.measure(event)).toEqual([30, 40, 1, 2]);
  expect(mod.sameLayout(event)).toBe(true);
  expect(mod.readRaw(event)).toBe(layout);

  mod.writeWidth(event, 99);
  expect(layout.width).toBe(99);

  const next = { x: 0, y: 0, width: 10, height: 20 };
  mod.writeLayout(event, next);
  expect(event.nativeEvent.layout).toBe(next);

  expect(mod.readRaw({ nativeEvent: { layout: null } })).toBeNull();
});
