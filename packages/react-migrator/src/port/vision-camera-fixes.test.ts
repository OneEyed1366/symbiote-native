import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const TARGETS = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

const REF_PROP_HANDLE_SOURCE = `
import React, { type Ref, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';

export interface MyHandle {
  zoomTo(zoom: number, rate?: number): Promise<void>;
  get ready(): boolean;
}

export interface MyProps {
  label?: string;
  ref?: Ref<MyHandle>;
}

export function MyView({ label, ref }: MyProps): React.ReactElement {
  const stateRef = useRef(true);
  useImperativeHandle(ref, () => ({
    async zoomTo(zoom, rate) {
      void zoom;
      void rate;
    },
    get ready() {
      return stateRef.current;
    },
  }));
  return <View accessibilityLabel={label} />;
}
`;

const TYPEOF_SNAPSHOT_SOURCE = `
import { useLayoutEffect } from 'react';

type Sub = { remove(): void };
type ListenerMethodName<T> = {
  [K in keyof T]: T[K] extends (listener: infer _L) => Sub ? K : never;
}[keyof T];

export function useListenerSub<T, K extends ListenerMethodName<T>>(
  target: T | undefined,
  method: K,
  callback: T[K] extends (listener: infer L) => Sub ? L | undefined : never,
): void {
  useLayoutEffect(() => {
    if (target == null) return;
    if (callback == null) return;
    type Func = (_: typeof callback) => Sub;
    const sub = (target[method] as Func)(callback);
    return () => sub.remove();
  }, [target, method, callback]);
}
`;

const NARROWED_GETTER_SOURCE = `
import { useCallback, useRef, useSyncExternalStore } from 'react';

interface Factory {
  items: string[];
  subscribe(onChanged: () => void): { remove(): void };
}

function useFactory(): Factory | undefined {
  return undefined;
}

export function useItems(): string[] {
  const factory = useFactory();
  const cached = useRef<string[]>([]);
  if (factory != null && cached.current.length === 0) {
    cached.current = factory.items;
  }
  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (factory == null) return () => {};
      const sub = factory.subscribe(() => {
        cached.current = factory.items;
        onStoreChange();
      });
      return () => sub.remove();
    },
    [factory],
  );
  const getSnapshot = useCallback(() => cached.current, []);
  return useSyncExternalStore(subscribe, getSnapshot);
}
`;

const RUNE_CYCLE_SOURCE = {
  'index.ts': `
    export * from './spec';
    export * from './hook';
    export * from './view';
  `,
  'spec.ts': `
    import type { MyView } from './view';
    export type ViewRef = typeof MyView;
    export interface SpecInfo { id: string }
  `,
  'hook.ts': `
    import { useMemo } from 'react';
    import type { SpecInfo } from './spec';
    export interface HookProps { info?: SpecInfo }
    export function useMyHook(props: HookProps): string {
      return useMemo(() => props.info?.id ?? 'none', [props.info]);
    }
  `,
  'view.tsx': `
    import React from 'react';
    import { Text } from 'react-native';
    import { type HookProps, useMyHook } from './hook';
    export function MyView(props: HookProps): React.ReactElement {
      const value = useMyHook(props);
      return <Text>{value}</Text>;
    }
  `,
};

describe.each(TARGETS)('vision-camera remaining fixes in %s', target => {
  it('types useImperativeHandle methods and getters from React 19 ref prop', () => {
    const port = portSource(
      `vision-camera-fixes/handle/${target}`,
      { 'index.tsx': REF_PROP_HANDLE_SOURCE },
      target,
    );
    expect(statusOf(port, 'MyView')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('rewrites typeof queries when snapshotting a guarded reactive read', () => {
    const port = portSource(
      `vision-camera-fixes/typeof/${target}`,
      { 'index.ts': TYPEOF_SNAPSHOT_SOURCE },
      target,
    );
    expect(statusOf(port, 'useListenerSub')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('narrows top-level getter calls across if guards', () => {
    const port = portSource(
      `vision-camera-fixes/narrow/${target}`,
      { 'index.ts': NARROWED_GETTER_SOURCE },
      target,
    );
    expect(statusOf(port, 'useItems')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });
});

it('follows rune module specifiers across type import cycles in Svelte', () => {
  const port = portSource(
    'vision-camera-fixes/rune-cycle',
    RUNE_CYCLE_SOURCE,
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

const SOLID_LISTENER_INFERENCE_SOURCE = `
import { useLayoutEffect } from 'react';
type Sub = { remove(): void };
type ListenerMethodName<T> = {
  [K in keyof T]: T[K] extends (listener: infer _L) => Sub ? K : never;
}[keyof T];
interface Session {
  addOnStartedListener(cb: () => void): Sub;
}
function useSession(): Session | undefined {
  return undefined;
}
function useListenerSub<T, K extends ListenerMethodName<T>>(
  target: T | undefined,
  method: K,
  callback: T[K] extends (listener: infer L) => Sub ? L | undefined : never,
): void {
  useLayoutEffect(() => {
    if (target == null || callback == null) return;
    type Func = (_: typeof callback) => Sub;
    const sub = (target[method] as Func)(callback);
    return () => sub.remove();
  }, [target, method, callback]);
}
export function useCam(options: { onStarted?: () => void }): void {
  const session = useSession();
  useListenerSub(session, 'addOnStartedListener', options.onStarted);
}
`;

it('infers Solid listener method names when passing hook accessor', () => {
  const port = portSource(
    'vision-camera-fixes/solid-listener',
    { 'index.ts': SOLID_LISTENER_INFERENCE_SOURCE },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'useCam')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});
