import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { h } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../../slow-compile.fixture';
import { portPackage } from '../port-package';
import { PORT_TARGET } from '../targets';
import type { IPortTarget } from '../targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

function assignCommittedTags(
  fabric: ReturnType<typeof installRecordingFabric>,
): WeakMap<object, number> {
  const committedRecordOf = fabric.committedRecordOf;
  const tags = new WeakMap<object, number>();
  let nextTag = 100;
  fabric.committedRecordOf = handle => {
    const record = committedRecordOf(handle);
    if (!record) return undefined;
    let tag = tags.get(record.handle);
    if (tag === undefined) {
      tag = nextTag++;
      tags.set(record.handle, tag);
    }
    return { ...record, tag };
  };
  return tags;
}

function installNativeModuleMocks() {
  const spies = {
    createGestureHandler: vi.fn(),
    attachGestureHandler: vi.fn(),
    dropGestureHandler: vi.fn(),
    configureRelations: vi.fn(),
  };
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: {
      ...spies,
      updateGestureHandlerConfig: vi.fn(),
      flushOperations: vi.fn(),
      getModuleId: () => 1,
    },
  });
  setReactNativeHost({
    codegenNativeComponent: (name: string) => name,
    I18nManager: { isRTL: false },
    NativeModules: { PlatformConstants: { forceTouchAvailable: false } },
    DeviceEventEmitter: {
      addListener: () => ({ remove() {} }),
      emit() {},
      removeAllListeners() {},
    },
  });
  return spies;
}

const HOST_CODE = `
import { h } from '@vue/runtime-core';
import { GestureHandlerRootView, LegacyFlatList, LegacyRefreshControl, LegacyScrollView } from './index';
export function Host(props: { scrollTestID?: string }) {
  return h(GestureHandlerRootView, {}, {
    default: () => [
      h(LegacyScrollView, { testID: props.scrollTestID, blocksHandlers: { current: { handlerTag: 992 } }, refreshControl: h(LegacyRefreshControl, { refreshing: false }) }),
      h(LegacyFlatList, { data: [1, 2], refreshControl: h(LegacyRefreshControl, { refreshing: false }) }, { item: () => null }),
    ],
  });
}
`;

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx] as const)(
  'attaches and drops real upstream legacy refresh gesture handlers on %s',
  async target => {
    const out = join(
      process.cwd(),
      `packages/react-migrator/.ports/vue-legacy-refresh-upstream/${target}`,
    );
    const require = createRequire(import.meta.url);
    const upstream = join(
      dirname(require.resolve('react-native-gesture-handler/package.json')),
      'src',
    );
    const report = portPackage(upstream, out, target as IPortTarget);
    expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    const hostFile = join(out, 'legacy-refresh-test.ts');
    writeFileSync(hostFile, HOST_CODE);

    const spies = installNativeModuleMocks();
    const { Host } = await import(/* @vite-ignore */ hostFile);
    const fabric = installRecordingFabric();
    const tags = assignCommittedTags(fabric);
    const root = 91_341;
    try {
      mount(root, { render: () => h(Host, { scrollTestID: 'legacy-scroll' }) });
      await vi.waitFor(() => {
        expect(spies.createGestureHandler).toHaveBeenCalledTimes(4);
        expect(spies.attachGestureHandler).toHaveBeenCalledTimes(4);
      });
      const scrolls = fabric.findAll(node => node.viewName === 'RCTScrollView');
      const refreshes = fabric.findAll(
        node => node.viewName === 'PullToRefreshView',
      );
      expect(scrolls).toHaveLength(2);
      expect(refreshes).toHaveLength(2);
      const expectedTags = [...scrolls, ...refreshes].map(node =>
        tags.get(node.handle),
      );
      expect(
        expectedTags.every(tag => typeof tag === 'number' && tag > 0),
      ).toBe(true);
      const attachedViews = spies.attachGestureHandler.mock.calls.map(
        ([, view]) => view,
      );
      expect(attachedViews.sort()).toEqual(expectedTags.sort());
      await vi.waitFor(() => {
        const refreshTags = refreshes.map(node => tags.get(node.handle));
        const refreshHandlers = spies.attachGestureHandler.mock.calls
          .filter(([, view]) => refreshTags.includes(view))
          .map(([handler]) => handler);
        const waits = spies.configureRelations.mock.calls.flatMap(
          ([, relations]) => relations.waitFor ?? [],
        );
        expect(waits).toEqual(expect.arrayContaining(refreshHandlers));
        expect(spies.configureRelations).toHaveBeenCalledWith(
          expect.any(Number),
          expect.objectContaining({
            blocksHandlers: { current: { handlerTag: 992 } },
          }),
        );
      });
    } finally {
      unmount(root);
      vi.unstubAllGlobals();
    }
    expect(spies.dropGestureHandler).toHaveBeenCalled();
    expect(
      spies.dropGestureHandler.mock.calls.map(([tag]) => tag).sort(),
    ).toEqual(
      spies.createGestureHandler.mock.calls.map(([, tag]) => tag).sort(),
    );
  },
  180_000,
);
