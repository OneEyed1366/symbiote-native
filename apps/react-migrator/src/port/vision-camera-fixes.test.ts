import '../slow-compile.fixture';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
    import type { useMyHook } from './hook';
    export type HookRef = typeof useMyHook;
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

const REST_PROPS_TO_HOOK_SOURCE = `
import React from 'react';
import { View } from 'react-native';

export interface BaseProps {
  device: string;
  isActive: boolean;
  optional?: number;
}
export interface CompProps extends BaseProps {
  mode?: string;
}
function useBase(props: BaseProps): { ok: boolean } {
  return { ok: Boolean(props.device && props.isActive) };
}
export function Comp({ mode = 'auto', ...props }: CompProps) {
  const res = useBase(props);
  return <View accessibilityLabel={mode + String(res.ok)} />;
}
`;

it('casts vue-sfc useAttrs rest holder to the omitted props type', () => {
  const port = portSource(
    'vision-camera-fixes/vue-sfc-rest-props',
    { 'index.tsx': REST_PROPS_TO_HOOK_SOURCE },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(port, 'Comp')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it('types angular setup inputs as full props so forwarded rest props satisfy hooks', () => {
  const port = portSource(
    'vision-camera-fixes/angular-rest-props',
    { 'index.tsx': REST_PROPS_TO_HOOK_SOURCE },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Comp')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

const THROW_GUARD_SOURCE = `
import React from 'react';
import { View } from 'react-native';

interface Device {
  id: string;
}
function useDevice(): Device | undefined {
  return undefined;
}
function DeviceView({ device }: { device: Device }) {
  return <View accessibilityLabel={device.id} />;
}
export function Scanner() {
  const device = useDevice();
  if (device == null) {
    throw new Error('No device available!');
  }
  return <DeviceView device={device} />;
}
`;

it.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('preserves narrowing across throwing null guard in %s', target => {
  const port = portSource(
    `vision-camera-fixes/throw-guard/${target}`,
    { 'index.tsx': THROW_GUARD_SOURCE },
    target,
  );
  expect(statusOf(port, 'Scanner')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('rewrites sibling hook imports to injectX in Angular', () => {
  const port = portSource(
    'vision-camera-fixes/angular-sibling-hook',
    {
      'index.ts': `
        import { useSampleDevice } from 'sample-camera';
        export function useScanner() {
          return useSampleDevice('back');
        }
      `,
    },
    PORT_TARGET.angular,
    {
      siblings: { 'sample-camera': 'sample-camera' },
    },
  );
  expect(statusOf(port, 'useScanner')).toBe('ported');
  const emitted = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(emitted).toContain('injectSampleDevice as useSampleDevice');
});

const MEMO_BARREL_SOURCE = {
  'index.ts': `
    export * from './views/Camera';
    export * from './consumer';
  `,
  'views/Camera.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    export interface CameraViewProps {
      isActive: boolean;
    }
    function CameraImpl(props: CameraViewProps) {
      return <View testID={props.isActive ? 'on' : 'off'} />;
    }
    export const Camera = React.memo(CameraImpl);
  `,
  'consumer.tsx': `
    import React from 'react';
    import { Camera } from './views/Camera';
    export function Preview() {
      return <Camera isActive={true} />;
    }
  `,
};

it.each([
  [PORT_TARGET.vueSfc, '.vue'],
  [PORT_TARGET.svelte, '.svelte'],
] as const)(
  're-exports and imports memoized component barrel from its actual %s SFC file',
  (target, ext) => {
    const port = portSource(
      `vision-camera-fixes/memo-barrel/${target}`,
      MEMO_BARREL_SOURCE,
      target,
    );
    const index = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(index).toContain(
      `export { default as Camera } from "./views/CameraImpl${ext}";`,
    );
    expect(index).not.toContain(`./views/Camera${ext}`);
    expect(existsSync(join(port.outDir, 'views', `CameraImpl${ext}`))).toBe(
      true,
    );
    expect(existsSync(join(port.outDir, 'views', `Camera${ext}`))).toBe(false);
    const preview = readFileSync(join(port.outDir, `Preview${ext}`), 'utf8');
    expect(preview).toContain(`from './views/CameraImpl${ext}'`);
    expect(preview).not.toContain(`./views/Camera${ext}`);
  },
);
