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
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

it('delivers the committed native button node to Solid callback and signal setter refs', async () => {
  const require = createRequire(import.meta.url);
  const upstream = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/solid-prop-ref-upstream',
  );
  const report = portPackage(upstream, out, PORT_TARGET.solid);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const host = join(out, 'prop-ref-test.tsx');
  writeFileSync(
    host,
    `import { createSignal } from 'solid-js';
import type { IHostInstance } from '@symbiote-native/solid';
import { ButtonComponent } from './components/GestureHandlerButton';
export function Host(props: { onCallbackNode: (node: unknown) => void }) {
  const [node, setNode] = createSignal<IHostInstance>();
  props.expose(() => node());
  return (
    <>
      <ButtonComponent testID="cb" ref={(n: unknown) => props.onCallbackNode(n)} />
      <ButtonComponent testID="setter" ref={setNode} />
    </>
  );
}
`,
  );

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: new Proxy(
      { getModuleId: () => 1 },
      {
        get: (target: Record<string, unknown>, key: string) =>
          key in target ? target[key] : vi.fn(),
      },
    ),
  });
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
  const root = 91_404;
  let readSetterNode: () => unknown = () => undefined;
  const onCallbackNode = vi.fn();
  try {
    const fabric = installRecordingFabric();
    mount(root, () =>
      createComponent(Host, {
        onCallbackNode,
        expose: (read: () => unknown) => {
          readSetterNode = read;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(onCallbackNode).toHaveBeenCalled();
      expect(readSetterNode()).toBeDefined();
    });
    expect(fabric.commits).toBeGreaterThan(0);
    const callbackNode = onCallbackNode.mock.lastCall?.[0];
    const setterNode = readSetterNode();
    expect(callbackNode).toBeDefined();
    expect(setterNode).toBeDefined();
    if (typeof callbackNode !== 'object' || callbackNode === null)
      throw new Error('Expected callback ref node object');
    if (typeof setterNode !== 'object' || setterNode === null)
      throw new Error('Expected setter ref node object');
    expect(fabric.committedRecordOf(callbackNode)).toBeDefined();
    expect(fabric.committedRecordOf(setterNode)).toBeDefined();
    const callbackView = fabric
      .findAll(() => true)
      .find(n => n.handle === callbackNode);
    const setterView = fabric
      .findAll(() => true)
      .find(n => n.handle === setterNode);
    expect(callbackView?.viewName).toContain('Button');
    expect(setterView?.viewName).toContain('Button');
  } finally {
    unmount(root);
    vi.unstubAllGlobals();
  }
}, 120_000);
