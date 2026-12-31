import '../slow-compile.fixture';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire, Module } from 'node:module';
import { compile } from 'svelte/compiler';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { setReactNativeHost } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { portPackage } from '../port/port-package';
import { PORT_TARGET } from '../port/targets';
import { typecheckPort } from '../oracle/typecheck';

// `recordingFabric` does not allocate native tags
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

// Keep native setup apart from the handler lifecycle assertions
function installHost(): void {
  setReactNativeHost({
    codegenNativeComponent: (name: string) => name,
    NativeModules: { PlatformConstants: { forceTouchAvailable: false } },
    DeviceEventEmitter: {
      addListener: () => ({ remove() {} }),
      emit() {},
      removeAllListeners() {},
    },
  });
}

// Keep component compilation separate from native lifecycle assertions
function createDetectorHost(out: string): string {
  const host = join(out, 'legacy-detector-test.mjs');
  const source = `<script>
    import Root from './components/GestureHandlerRootView.svelte';
    import Detector from './handlers/gestures/GestureDetector/GestureDetector.svelte';
    import { GestureObjects } from './handlers/gestures/gestureObjects';
    const gesture = GestureObjects.Tap();
  </script><Root><Detector {gesture}><view testID="detector-child" /></Detector></Root>`;
  writeFileSync(
    host,
    compile(source, {
      filename: 'legacy-detector-test.svelte',
      generate: 'client',
    }).js.code,
  );
  return host;
}

vi.mock(
  'react-native',
  () => import('../../../reanimated/test-support/react-native'),
);
vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

it('attaches the upstream animated detector to its child and drops the handler', async () => {
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/legacy-detector-upstream',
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
  expect(
    typecheckPort(out, PORT_TARGET.svelte).filter(line =>
      line.startsWith(
        'handlers/gestures/GestureDetector/GestureDetector.svelte:',
      ),
    ),
  ).toEqual([]);
  const createGestureHandler = vi.fn();
  const attachGestureHandler = vi.fn();
  const dropGestureHandler = vi.fn();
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
      setGestureHandlerConfig: vi.fn(),
      configureRelations: vi.fn(),
      flushOperations: vi.fn(),
      getModuleId: () => 1,
    },
  });
  installHost();
  const adapter = await import('@symbiote-native/reanimated/svelte');
  const load = vi.fn(() => adapter);
  const originalLoad = Reflect.get(Module, '_load');
  Reflect.set(Module, '_load', (name: string, ...args: unknown[]) =>
    name === '@symbiote-native/reanimated/svelte'
      ? load()
      : Reflect.apply(originalLoad, Module, [name, ...args]),
  );
  const fabric = installRecordingFabric();
  const tags = assignCommittedTags(fabric);
  const root = 91_332;
  try {
    const host = createDetectorHost(out);
    const { default: Host } = await import(/* @vite-ignore */ host);
    mount(root, Host);
    await vi.waitFor(() => expect(attachGestureHandler).toHaveBeenCalled());
    const child = fabric.find(node => node.props.testID === 'detector-child');
    expect(child).toBeDefined();
    if (!child) throw new Error('Missing detector child');
    expect(load).toHaveBeenCalled();
    expect(attachGestureHandler.mock.calls.map(([, tag]) => tag)).toContain(
      tags.get(child.handle),
    );
  } finally {
    unmount(root);
    Reflect.set(Module, '_load', originalLoad);
    vi.unstubAllGlobals();
  }
  expect(dropGestureHandler.mock.calls.map(([tag]) => tag).sort()).toEqual(
    createGestureHandler.mock.calls.map(([, tag]) => tag).sort(),
  );
}, 60_000);
