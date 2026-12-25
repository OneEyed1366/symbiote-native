import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { compile } from 'svelte/compiler';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { portPackage } from '../port/port-package';
import { PORT_TARGET } from '../port/targets';

function assignCommittedTags(
  fabric: ReturnType<typeof installRecordingFabric>,
): WeakMap<object, number> {
  const committedRecordOf = fabric.committedRecordOf;
  const tags = new WeakMap<object, number>();
  let nextTag = 100;
  fabric.committedRecordOf = handle => {
    const record = committedRecordOf(handle);
    if (!record) return undefined;
    let tag = tags.get(handle);
    if (tag === undefined) {
      tag = nextTag++;
      tags.set(handle, tag);
    }
    return { ...record, tag };
  };
  return tags;
}

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

it('attaches and drops the legacy refresh gesture handler', async () => {
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/legacy-refresh-upstream',
  );
  const require = createRequire(import.meta.url);
  const upstream = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const report = portPackage(upstream, out, PORT_TARGET.svelte);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const host = join(out, 'legacy-refresh-test.mjs');
  const source = `<script>
    import Root from './components/GestureHandlerRootView.svelte';
    import ScrollView from './components/LegacyScrollView.svelte';
    import { LegacyRefreshControl } from './components/GestureComponents';
    import { drawData } from './ported-component';
    let refresh = drawData({ type: LegacyRefreshControl, props: { refreshing: false } });
  </script><Root><ScrollView refreshControl={refresh} /></Root>`;
  writeFileSync(
    host,
    compile(source, {
      filename: 'legacy-refresh-test.svelte',
      generate: 'client',
    }).js.code,
  );
  const createGestureHandler = vi.fn();
  const attachGestureHandler = vi.fn();
  const dropGestureHandler = vi.fn();
  const configureRelations = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: {
      createGestureHandler,
      attachGestureHandler,
      dropGestureHandler,
      updateGestureHandlerConfig: vi.fn(),
      configureRelations,
      flushOperations: vi.fn(),
      getModuleId: () => 1,
    },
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
  const fabric = installRecordingFabric();
  const tags = assignCommittedTags(fabric);
  expect(tags).toBeDefined();
  const root = 91_331;
  try {
    mount(root, Host);
    await vi.waitFor(() => {
      expect(
        fabric.find(node => node.viewName === 'RCTScrollView'),
      ).toBeDefined();
      expect(
        fabric.find(node => node.viewName === 'PullToRefreshView'),
      ).toBeDefined();
    });
    await vi.waitFor(() => expect(attachGestureHandler).toHaveBeenCalled());
    expect(createGestureHandler).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(createGestureHandler).toHaveBeenCalledTimes(2),
    );
    expect(attachGestureHandler).toHaveBeenCalledTimes(2);
    const scroll = fabric.find(node => node.viewName === 'RCTScrollView');
    const refresh = fabric.find(node => node.viewName === 'PullToRefreshView');
    expect(scroll).toBeDefined();
    expect(refresh).toBeDefined();
    if (!scroll || !refresh) throw new Error('Missing scroll or refresh view');
    expect(attachGestureHandler.mock.calls.map(([, view]) => view)).toContain(
      tags.get(scroll.handle),
    );
    expect(attachGestureHandler.mock.calls.map(([, view]) => view)).toContain(
      tags.get(refresh.handle),
    );
    expect(attachGestureHandler.mock.calls.every(([, view]) => view > 0)).toBe(
      true,
    );
    await vi.waitFor(() =>
      expect(configureRelations).toHaveBeenCalledWith(
        attachGestureHandler.mock.calls.find(
          ([, view]) => view === tags.get(scroll.handle),
        )?.[0],
        expect.objectContaining({
          waitFor: expect.arrayContaining([
            attachGestureHandler.mock.calls.find(
              ([, view]) => view === tags.get(refresh.handle),
            )?.[0],
          ]),
        }),
      ),
    );
  } finally {
    unmount(root);
    vi.unstubAllGlobals();
  }
  expect(dropGestureHandler).toHaveBeenCalled();
  expect(dropGestureHandler.mock.calls.map(([tag]) => tag).sort()).toEqual(
    createGestureHandler.mock.calls.map(([, tag]) => tag).sort(),
  );
}, 60_000);
