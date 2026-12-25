import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import type { Component } from 'solid-js';
import { createComponent, mergeProps } from 'solid-js';
import { mount, unmount } from '@symbiote-native/solid';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { portPackage } from '../port/port-package';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

it('propagates, drops and restores block on upstream v3 scroll refresh control', async () => {
  const require = createRequire(import.meta.url);
  const upstream = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/solid-gesture-refresh-v3-runtime',
  );
  const report = portPackage(upstream, out, PORT_TARGET.solid);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const host = join(out, 'refresh-v3-test-host.tsx');
  writeFileSync(
    host,
    `import { createSignal } from 'solid-js';
import Root from './components/GestureHandlerRootView';
import { ScrollView } from './v3/components/GestureComponents';
export function Host(props: any) {
  const [refresh, setRefresh] = createSignal(props.refresh);
  props.expose((next: any) => setRefresh(() => next));
  return <Root><ScrollView refreshControl={refresh()} onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={props.onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER} /></Root>;
}
`,
  );
  const refresh = portSource(
    'solid-refresh-block-probe',
    {
      'index.tsx': `import { RefreshControl } from 'react-native';
import { createEffect } from 'solid-js';
export function Refresh(props: any) {
  createEffect(() => props.onBlock(props.block));
  return <RefreshControl refreshing={false} />;
}`,
    },
    PORT_TARGET.solid,
  );
  const { Refresh } = await import(
    /* @vite-ignore */ join(refresh.outDir, 'index.tsx')
  );

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  const nativeModuleDefaults = {
    getModuleId: () => 1,
  };
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: new Proxy(nativeModuleDefaults, {
      get: (target, key) =>
        key in target
          ? Reflect.get(target, key)
          : (Reflect.get(target, '__mock_' + String(key)) ??
            (Reflect.set(target, '__mock_' + String(key), vi.fn()) &&
              Reflect.get(target, '__mock_' + String(key)))),
    }),
  });
  const { drawData } = await import(
    /* @vite-ignore */ join(out, 'ported-component.ts')
  );
  const { NativeView } = await import(
    /* @vite-ignore */ join(out, 'native-view.ts')
  );
  const NativeViewComponent = NativeView as Component<
    { view: string } & Record<string, unknown>
  >;
  setReactNativeHost({
    codegenNativeComponent: (name: string) => (props: object) =>
      createComponent(NativeViewComponent, mergeProps({ view: name }, props)),
    NativeModules: { PlatformConstants: { forceTouchAvailable: false } },
    DeviceEventEmitter: {
      addListener: () => ({ remove() {} }),
      emit() {},
      removeAllListeners() {},
    },
  });
  const { Host } = await import(/* @vite-ignore */ host);
  const onBlock = vi.fn();
  const onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER = vi.fn();
  const root = 91_332;
  let update: (next: ReturnType<typeof drawData> | null) => void = () => {};
  const fabric = installRecordingFabric();
  mount(root, () =>
    createComponent(Host, {
      refresh: drawData({ type: Refresh, props: { onBlock } }),
      expose: (next: typeof update) => {
        update = next;
      },
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER,
    }),
  );
  try {
    await vi.waitFor(() =>
      expect(onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER).toHaveBeenCalled(),
    );
    await vi.waitFor(() =>
      expect(onBlock).toHaveBeenLastCalledWith(
        onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER.mock.lastCall?.[0],
      ),
    );
    expect(
      fabric.find(node => node.viewName === 'PullToRefreshView'),
    ).toBeDefined();
    update(null);
    await new Promise(resolve => setTimeout(resolve, 0));
    const onRestoredBlock = vi.fn();
    update(drawData({ type: Refresh, props: { onBlock: onRestoredBlock } }));
    await vi.waitFor(() =>
      expect(onRestoredBlock).toHaveBeenLastCalledWith(
        onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER.mock.lastCall?.[0],
      ),
    );
  } finally {
    unmount(root);
    vi.unstubAllGlobals();
  }
}, 120_000);
