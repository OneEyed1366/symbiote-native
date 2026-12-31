import '../slow-compile.fixture';
import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const fabric = installRecordingFabric();
const registerNative = vi.hoisted(() => vi.fn((name: string) => name));
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: registerNative,
}));

it('renders a wrapped host and retains its node through prop changes', async () => {
  const port = portSource(
    'svelte-live-intrinsic-wrapper',
    {
      'wrapper.tsx': `
      import React from 'react';
      import { Frame } from './frame';
      export default function wrap<P extends object>(Component: React.ComponentType<P>) {
        const Wrapped = (props: P) => <Frame><Component {...props} /></Frame>;
        Wrapped.displayName = typeof Component === 'string' ? Component : 'Wrapped';
        return Wrapped;
      }`,
      'frame.tsx': `import { View } from 'react-native'; import type { ReactNode } from 'react';
      export function Frame({ children }: { children?: ReactNode }) { return <View>{children}</View>; }`,
      'Native.ts': `import type { ViewProps } from 'react-native';
        import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
        export default codegenNativeComponent<ViewProps>('RNGestureHandlerButton');`,
      'index.tsx': `
      import { useState } from 'react';
      import { View, Text, type ViewProps, type HostComponent } from 'react-native';
      import wrap from './wrapper';
      import Native from './Native';
      export const Wrapped = wrap<ViewProps>(View);
      export const WrappedNative = wrap<ViewProps>(Native as HostComponent<ViewProps>);
      export function Parent({ onRef }: { onRef: (node: unknown) => void }) {
        const [label, setLabel] = useState('a');
        return <View testID="parent" onLayout={() => setLabel('b')}>
          <Wrapped ref={onRef} testID="wrapped" accessibilityLabel={label}><Text>{label}</Text></Wrapped>
        </View>;
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const { Parent, Wrapped, WrappedNative } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const live = createLiveTree(fabric);
  const root = 90_873;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const node = (id: string) =>
    live.findLive(live.appRoot(), entry => entry.props.testID === id);
  const onRef = vi.fn();
  mount(root, Parent, { onRef });
  try {
    await tick();
    const first = node('wrapped');
    expect(first?.props.accessibilityLabel).toBe('a');
    expect(onRef).toHaveBeenCalledTimes(1);
    expect(onRef).toHaveBeenCalledWith(first?.handle);
    expect(
      live.findLive(live.appRoot(), entry => entry.viewName === 'RCTRawText')
        ?.props.text,
    ).toBe('a');
    fabric.fireEvent(Object(node('parent')?.handle), 'topLayout', {});
    await tick();
    expect(node('wrapped')?.handle).toBe(first?.handle);
    expect(node('wrapped')?.props.accessibilityLabel).toBe('b');
    expect(onRef).toHaveBeenCalledTimes(1);
  } finally {
    unmount(root);
  }
  expect(onRef).toHaveBeenLastCalledWith(null);
  const box = { current: null };
  mount(root, Wrapped, { testID: 'ref', ref: box });
  try {
    await tick();
    const attached = fabric.find(entry => entry.props.testID === 'ref');
    expect(attached).toBeDefined();
    expect(box.current).toBe(attached?.handle);
  } finally {
    unmount(root);
  }
  expect(box.current).toBeNull();
  const callback = vi.fn();
  mount(root, WrappedNative, { testID: 'codegen', ref: callback });
  try {
    await tick();
    const native = fabric.find(entry => entry.props.testID === 'codegen');
    expect(registerNative).toHaveBeenCalledWith('RNGestureHandlerButton');
    expect(native?.viewName).toBe('RNGestureHandlerButton');
    expect(callback).toHaveBeenCalledWith(native?.handle);
  } finally {
    unmount(root);
  }
  expect(callback).toHaveBeenLastCalledWith(null);
});

it('updates a gesture and its wrapped child from the same prop split', async () => {
  const port = portSource(
    'svelte-live-native-wrapper',
    {
      'index.tsx': `
      import React, { useState } from 'react';
      import { View } from 'react-native';
      import { createWrapper } from './wrapper';
      export const seen: unknown[] = [];
      function Child({ title }: { title?: string }) {
        return <View testID="child" accessibilityLabel={title} />;
      }
      const Wrapped = createWrapper(Child, { tag: 'default' }, false);
      export function Parent() {
        const [value, setValue] = useState('a');
        return <View testID="gesture-parent" onLayout={() => setValue('b')}>
          <Wrapped tag={value} title={value} onGestureUpdate={value => seen.push(value)} />
        </View>;
      }
    `,
      'wrapper.tsx': `
      import React, { useEffect } from 'react';
      import { Detector } from './detector';
      import { useNativeGesture } from './hook';
      type ChildProps = { title?: string };
      type Props = ChildProps & { tag?: string; onGestureUpdate?: (value: unknown) => void; [key: string]: unknown };
      export function createWrapper(ChildComponent: React.ComponentType<ChildProps>, config: Record<string, unknown>, countAsHandled: boolean) {
        const Wrapped = (props: Props) => {
          const { onGestureUpdate, ...restProps } = props;
          const { gestureHandlerProps, childProps } = Object.keys(restProps).reduce((res, key) => {
            if (key === 'tag') res.gestureHandlerProps[key] = props[key];
            else res.childProps[key] = props[key];
            return res;
          }, { gestureHandlerProps: { ...config }, childProps: {} as ChildProps & Record<string, unknown> });
          gestureHandlerProps.disableReanimated = true;
          if (!countAsHandled) gestureHandlerProps.countNativeAsHandled = false;
          const native = useNativeGesture(gestureHandlerProps);
          useEffect(() => { onGestureUpdate?.(native); }, [native, onGestureUpdate]);
          return <Detector gesture={native}><ChildComponent {...childProps} /></Detector>;
        };
        return Wrapped;
      }
    `,
      'hook.ts': `
      import { useMemo } from 'react';
      export function useNativeGesture(config: Record<string, unknown>) {
        return useMemo(() => config, [config]);
      }
    `,
      'detector.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      export function Detector({ gesture, children }: { gesture: Record<string, unknown>; children?: React.ReactNode }) {
        return <View testID="detector" accessibilityLabel={String(gesture.tag)}>{children}</View>;
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'createWrapper')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const { Parent, seen } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const live = createLiveTree(fabric);
  const root = 90_872;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const node = (id: string) => {
    const parent = fabric.find(
      entry => entry.props.testID === 'gesture-parent',
    );
    return (
      parent && live.findLive(parent.handle, entry => entry.props.testID === id)
    );
  };
  mount(root, Parent);
  try {
    await tick();
    const first = node('child');
    expect(first?.props.accessibilityLabel).toBe('a');
    expect(node('detector')?.props.accessibilityLabel).toBe('a');
    expect(seen.at(-1)).toEqual({
      tag: 'a',
      disableReanimated: true,
      countNativeAsHandled: false,
    });
    fabric.fireEvent(Object(node('gesture-parent')?.handle), 'topLayout', {});
    await tick();
    expect(node('child')?.props.accessibilityLabel).toBe('b');
    expect(node('child')?.handle).toBe(first?.handle);
    expect(node('detector')?.props.accessibilityLabel).toBe('b');
    expect(seen.at(-1)).toEqual({
      tag: 'b',
      disableReanimated: true,
      countNativeAsHandled: false,
    });
  } finally {
    unmount(root);
  }
});
