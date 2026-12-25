import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { createComponent } from 'solid-js';
import { mount, unmount } from '@symbiote-native/solid';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { portPackage } from '../port/port-package';
import { PORT_TARGET } from '../port/targets';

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

it('attaches and drops the legacy refresh gesture handler on legacy scroll hosts', async () => {
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/solid-legacy-refresh-upstream',
  );
  const require = createRequire(import.meta.url);
  const upstream = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const report = portPackage(upstream, out, PORT_TARGET.solid);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const host = join(out, 'legacy-refresh-test.tsx');
  writeFileSync(
    host,
    `import Root from './components/GestureHandlerRootView';
import { LegacyFlatList, LegacyRefreshControl, LegacyScrollView } from './components/GestureComponents';
import { drawData } from './ported-component';
export function Host(props: any) {
  const makeRefresh = () => drawData({ type: LegacyRefreshControl, props: { refreshing: false } });
  return (
    <Root>
      <LegacyScrollView testID={props.scrollTestID} refreshControl={makeRefresh()} />
      <LegacyFlatList
        data={[1, 2]}
        renderItem={() => null}
        refreshControl={makeRefresh()}
      />
    </Root>
  );
}
`,
  );
  const spies = installNativeModuleMocks();
  const { Host } = await import(/* @vite-ignore */ host);
  const fabric = installRecordingFabric();
  const tags = assignCommittedTags(fabric);
  expect(tags).toBeDefined();
  const root = 91_333;
  try {
    mount(root, () => createComponent(Host, {}));
    await vi.waitFor(() => {
      expect(
        fabric.findAll(node => node.viewName === 'RCTScrollView').length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        fabric.findAll(node => node.viewName === 'PullToRefreshView').length,
      ).toBeGreaterThanOrEqual(2);
    });

    await vi.waitFor(() =>
      expect(spies.attachGestureHandler).toHaveBeenCalled(),
    );
    await vi.waitFor(() =>
      expect(spies.createGestureHandler).toHaveBeenCalledTimes(4),
    );
    const scroll = fabric
      .findAll(node => node.viewName === 'RCTScrollView')
      .find(node => tags.get(node.handle) !== undefined);
    const refresh = fabric
      .findAll(node => node.viewName === 'PullToRefreshView')
      .find(node => tags.get(node.handle) !== undefined);
    expect(scroll).toBeDefined();
    expect(refresh).toBeDefined();
    if (!scroll || !refresh) throw new Error('Missing scroll or refresh view');
    const attachedViews = spies.attachGestureHandler.mock.calls.map(
      ([, view]) => view,
    );
    expect(
      attachedViews.every(view => typeof view === 'number' && view > 0),
    ).toBe(true);
    expect(attachedViews).toContain(tags.get(scroll.handle));
    expect(attachedViews).toContain(tags.get(refresh.handle));
    await vi.waitFor(() =>
      expect(spies.configureRelations).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({ waitFor: expect.any(Array) }),
      ),
    );
  } finally {
    unmount(root);
    vi.unstubAllGlobals();
  }
  expect(spies.dropGestureHandler).toHaveBeenCalled();
  expect(
    spies.dropGestureHandler.mock.calls.map(([tag]) => tag).sort(),
  ).toEqual(spies.createGestureHandler.mock.calls.map(([, tag]) => tag).sort());
}, 120_000);
