import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'infers the prepared value and previous value of a wrapped reaction in %s',
  target => {
    const port = portSource(
      `hook-prepared-result/${target}`,
      {
        'index.ts': `
          import { useAnimatedReaction as useOriginal } from 'react-native-reanimated';
          export const useAnimatedReaction: typeof useOriginal = (prepare, react) => useOriginal(prepare, react);
          export function useHeight() {
            useAnimatedReaction(() => 42, (height, previous) => {
              height.toFixed();
              previous?.toFixed();
            });
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'useHeight')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'infers the updater result through a derived value wrapper in %s',
  target => {
    const port = portSource(
      `hook-derived-result/${target}`,
      {
        'index.ts': `
          import { useDerivedValue as useOriginal } from 'react-native-reanimated';
          export const useDerivedValue: typeof useOriginal = updater => useOriginal(updater);
          export function useHeight() {
            const height = useDerivedValue(() => 42);
            return height.value.toFixed();
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'useHeight')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'infers the native payload and context of a wrapped useHandler in %s',
  target => {
    const port = portSource(
      `hook-event-context/${target}`,
      {
        'index.ts': `
          import { useHandler as useOriginal } from 'react-native-reanimated';
          export const useHandler: typeof useOriginal = handlers => useOriginal(handlers);
          type Events = { move?: (event: { height: number }, context: { count: number }) => void };
          export function useWatch(events: Events) {
            const { context } = useHandler(events);
            return context.count.toFixed();
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'useWatch')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'accepts dependencies when the native wrapper ignores them in %s',
  target => {
    const port = portSource(
      `hook-ignored-deps/${target}`,
      {
        'index.ts': `
          import { useHandler as useOriginal } from 'react-native-reanimated';
          export const useHandler: typeof useOriginal = handlers => useOriginal(handlers);
          export function useWatch(deps: unknown[]) {
            const { context } = useHandler({}, deps);
            return context;
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'useHandler')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'infers a worklet payload from the returned handler in %s',
  target => {
    const port = portSource(
      `hook-payload/${target}`,
      {
        'index.ts': `
          import { useEvent } from 'react-native-reanimated';
          type Listener = () => (event: { height: number }) => void;
          export const useHeight: Listener = () => {
            return useEvent(event => { event.height.toFixed(); }, ['move']);
          };
        `,
      },
      target,
    );
    expect(statusOf(port, 'useHeight')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'keeps callback parameter types from a typeof hook signature in %s',
  target => {
    const port = portSource(
      `hook-signature/${target}`,
      {
        'index.ts': `
          import { useAnimatedReaction as useOriginal } from 'react-native-reanimated';
          export const useAnimatedReaction: typeof useOriginal = (prepare, react) =>
            useOriginal(prepare, react);
        `,
      },
      target,
    );
    expect(statusOf(port, 'useAnimatedReaction')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid])(
  'does not double-box reactive parameters of a local typeof hook wrapper in %s',
  target => {
    const port = portSource(
      `local-hook-typeof/${target}`,
      {
        'hooks.ts': `
          import { useMemo } from 'react';
          type Handlers = { onMove?: (height: number) => void };
          export function useLocalHandler(handler: Handlers, deps?: unknown[]): void {
            useMemo(() => handler, deps ?? []);
          }
        `,
        'index.ts': `
          import { useMemo, useState } from 'react';
          import { useLocalHandler } from './hooks';
          export const useSmoothLocalHandler: typeof useLocalHandler = (
            unstableHandler,
            deps,
          ) => {
            const handler = useMemo(() => unstableHandler, deps ?? []);
            const next = () => handler.onMove?.(1);
            useLocalHandler({ onMove: () => next() }, deps);
          };
          export function useCaller() {
            const [height] = useState(0);
            useSmoothLocalHandler({ onMove: () => height }, [height]);
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'useSmoothLocalHandler')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
