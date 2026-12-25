import '../slow-compile.fixture';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { compile } from 'svelte/compiler';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { portPackage } from '../port/port-package';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

it('preserves the gesture when the upstream v3 scroll refresh is removed and restored', async () => {
  const require = createRequire(import.meta.url);
  const source = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/gesture-refresh-upstream',
  );
  const report = portPackage(source, out, PORT_TARGET.svelte);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const host = join(out, 'refresh-test-host.mjs');
  const hostSource = `<script>
    import Root from './components/GestureHandlerRootView.svelte';
    import ScrollView from './v3/components/ScrollView.svelte';
    let { refresh, expose, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER } = $props();
    let current = $state.raw(refresh);
    expose(next => { current = next; });
  </script><Root><ScrollView refreshControl={current} {onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER} /></Root>`;
  writeFileSync(
    host,
    compile(hostSource, {
      filename: 'refresh-test-host.svelte',
      generate: 'client',
    }).js.code,
  );
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: new Proxy({}, { get: () => vi.fn() }),
  });
  setReactNativeHost({
    codegenNativeComponent: (name: string) => name,
    NativeModules: { PlatformConstants: { forceTouchAvailable: false } },
    DeviceEventEmitter: {
      addListener: () => ({ remove() {} }),
      emit() {},
      removeAllListeners() {},
    },
  });
  const { default: Host } = await import(/* @vite-ignore */ host);
  const { drawData } = await import(
    /* @vite-ignore */ join(out, 'ported-component.ts')
  );
  const refresh = portSource(
    'gesture-refresh-component',
    {
      'index.tsx': `import React from 'react'; import { RefreshControl } from 'react-native';
      export function Refresh({ block, onBlock }: any) {
        React.useEffect(() => { onBlock(block); }, [block]);
        return <RefreshControl refreshing={false} />;
      }`,
    },
    PORT_TARGET.svelte,
  );
  const { default: Refresh } = await import(
    /* @vite-ignore */ join(refresh.outDir, 'Refresh.svelte')
  );
  const onBlock = vi.fn();
  const onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER = vi.fn();
  const fabric = installRecordingFabric();
  const root = 91_330;
  let update: (next: ReturnType<typeof drawData> | null) => void = () => {};
  mount(root, Host, {
    refresh: drawData({ type: Refresh, props: { onBlock } }),
    expose: (next: typeof update) => {
      update = next;
    },
    onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER,
  });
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
}, 60_000);
