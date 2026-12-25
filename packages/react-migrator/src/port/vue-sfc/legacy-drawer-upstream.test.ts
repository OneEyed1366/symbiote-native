import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { nextTick } from '@vue/runtime-core';
import { h } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  Keyboard,
  Platform,
  StyleSheet,
  setNativeViewConfigSource,
  setReactNativeHost,
} from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, onTestFinished, vi } from 'vitest';
import '../../slow-compile.fixture';
import { portPackage } from '../port-package';
import { PORT_TARGET } from '../targets';
import type { IPortTarget } from '../targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

function stubPlatform(os: 'android' | 'ios') {
  const previous = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  onTestFinished(() => {
    if (previous) Object.defineProperty(Platform, 'OS', previous);
  });
}

function installDrawerHost() {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('nativeModuleProxy', {
    RNGestureHandlerModule: {
      createGestureHandler: vi.fn(),
      attachGestureHandler: vi.fn(),
      dropGestureHandler: vi.fn(),
      updateGestureHandlerConfig: vi.fn(),
      configureRelations: vi.fn(),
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
  setNativeViewConfigSource(name =>
    name === 'AndroidDrawerLayout'
      ? {
          directEventTypes: {
            topDrawerOpen: { registrationName: 'onDrawerOpen' },
            topDrawerClose: { registrationName: 'onDrawerClose' },
            topDrawerSlide: { registrationName: 'onDrawerSlide' },
            topDrawerStateChanged: { registrationName: 'onDrawerStateChanged' },
          },
        }
      : undefined,
  );
  onTestFinished(() => vi.unstubAllGlobals());
}

const HOST_CODE = `
import { defineComponent, h } from '@vue/runtime-core';
import { GestureHandlerRootView, LegacyDrawerLayoutAndroid } from './index';
export function createHost(on: Record<string, unknown>) {
  return defineComponent({
    setup() {
      return () => h(GestureHandlerRootView, {}, {
        default: () => [h(LegacyDrawerLayoutAndroid as never, {
          ...on,
          renderNavigationView: () => h('view', { testID: 'navigation' }),
        }, { default: () => h('view', { testID: 'content' }) })],
      });
    },
  });
}
`;

const drawerFabric = installRecordingFabric();

type IDrawerRun = {
  fabric: ReturnType<typeof installRecordingFabric>;
  receive: ReturnType<typeof vi.fn>;
  onOpen: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
  onState: ReturnType<typeof vi.fn>;
  onSlide: ReturnType<typeof vi.fn>;
  dismiss: ReturnType<typeof vi.spyOn>;
};

async function runDrawerBehavior(drawerState: IDrawerRun) {
  await vi.waitFor(() =>
    expect(
      drawerState.fabric.find(node => node.viewName === 'AndroidDrawerLayout'),
    ).toBeDefined(),
  );
  await nextTick();
  const drawer = drawerState.fabric.find(
    node => node.viewName === 'AndroidDrawerLayout',
  )!;
  expect(
    drawerState.fabric.find(node => node.props.testID === 'content'),
  ).toBeDefined();
  expect(
    drawerState.fabric.find(node => node.props.testID === 'navigation'),
  ).toBeDefined();
  expect(drawer.props).toMatchObject({
    drawerWidth: 260,
    drawerPosition: 'left',
    drawerBackgroundColor: 'white',
  });
  expect(drawer.props).not.toHaveProperty('renderNavigationView');
  expect(
    StyleSheet.flatten(
      drawerState.fabric.find(
        n => StyleSheet.flatten(n.props.style)?.backgroundColor === '#123456',
      )?.props.style,
    ),
  ).toBeTruthy();
  expect(
    StyleSheet.flatten(
      drawerState.fabric.find(
        n =>
          StyleSheet.flatten(n.props.style)?.backgroundColor ===
          'rgba(0, 0, 0, 0.251)',
      )?.props.style,
    ),
  ).toMatchObject({ backgroundColor: 'rgba(0, 0, 0, 0.251)' });

  const proxy = drawerState.receive.mock.calls.at(-1)?.[0] as Record<
    string,
    unknown
  > | null;
  expect(proxy).toBeTruthy();
  expect(typeof proxy?.openDrawer).toBe('function');
  expect(typeof proxy?.closeDrawer).toBe('function');
  for (const method of [
    'blur',
    'focus',
    'measure',
    'measureInWindow',
    'measureLayout',
    'setNativeProps',
  ]) {
    expect(proxy).toHaveProperty(method, expect.any(Function));
  }
  (proxy!.openDrawer as () => void).call(proxy);
  (proxy!.closeDrawer as () => void).call(proxy);
  expect(
    drawerState.fabric.commands
      .filter(c => c.handle === drawer.handle)
      .map(c => c.commandName),
  ).toEqual(['openDrawer', 'closeDrawer']);

  drawerState.fabric.fireEvent(drawer.handle, 'topDrawerOpen', {});
  await nextTick();
  expect(drawerState.onOpen).toHaveBeenCalledTimes(1);
  expect(
    drawerState.fabric.find(node => node.props.pointerEvents === 'auto'),
  ).toBeDefined();
  drawerState.fabric.fireEvent(drawer.handle, 'topDrawerStateChanged', {
    drawerState: 1,
  });
  expect(drawerState.onState).toHaveBeenCalledWith('Dragging');
  drawerState.fabric.fireEvent(drawer.handle, 'topDrawerSlide', {
    drawerOffset: 0.4,
  });
  expect(drawerState.onSlide).toHaveBeenCalledTimes(1);
  expect(drawerState.dismiss).toHaveBeenCalledTimes(1);
  drawerState.fabric.fireEvent(drawer.handle, 'topDrawerClose', {});
  await nextTick();
  expect(drawerState.onClose).toHaveBeenCalledTimes(1);
  expect(
    drawerState.fabric.find(node => node.props.pointerEvents === 'none'),
  ).toBeDefined();
}

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx] as const)(
  'renders real upstream drawer navigation and content and dispatches commands from its ref on %s',
  async target => {
    const out = join(
      process.cwd(),
      `packages/react-migrator/.ports/vue-legacy-drawer-upstream/${target}`,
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
    const hostFile = join(out, 'legacy-drawer-test.ts');
    writeFileSync(hostFile, HOST_CODE);
    stubPlatform('android');
    installDrawerHost();

    const { createHost } = await import(/* @vite-ignore */ hostFile);
    const fabric = drawerFabric;
    fabric.reset();
    const onOpen = vi.fn(),
      onClose = vi.fn(),
      onState = vi.fn(),
      onSlide = vi.fn(),
      receive = vi.fn();
    const dismiss = vi.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    onTestFinished(() => dismiss.mockRestore());
    const root = target === PORT_TARGET.vueSfc ? 91_355 : 91_357;
    try {
      mount(root, {
        render: () =>
          h(
            createHost({
              drawerWidth: 260,
              drawerPosition: 'left',
              drawerLockMode: 'unlocked',
              statusBarBackgroundColor: '#123456',
              keyboardDismissMode: 'on-drag',
              onDrawerOpen: onOpen,
              onDrawerClose: onClose,
              onDrawerStateChanged: onState,
              onDrawerSlide: onSlide,
              ref: receive,
            }),
          ),
      });
      await runDrawerBehavior({
        fabric,
        receive,
        onOpen,
        onClose,
        onState,
        onSlide,
        dismiss,
      });
    } finally {
      unmount(root);
      await nextTick();
    }
    expect(receive.mock.calls.at(-1)?.[0]).toBeNull();
  },
  180_000,
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx] as const)(
  'keeps the iOS drawer fallback and rejects drawer and native instance methods on %s',
  async target => {
    const out = join(
      process.cwd(),
      `packages/react-migrator/.ports/vue-legacy-drawer-upstream/${target}`,
    );
    const require = createRequire(import.meta.url);
    const upstream = join(
      dirname(require.resolve('react-native-gesture-handler/package.json')),
      'src',
    );
    const report = portPackage(upstream, out, target);
    expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    const hostFile = join(out, 'legacy-drawer-test.ts');
    writeFileSync(hostFile, HOST_CODE);
    stubPlatform('ios');
    installDrawerHost();
    const { createHost } = await import(/* @vite-ignore */ hostFile);
    const fabric = drawerFabric;
    fabric.reset();
    const receive = vi.fn();
    const root = target === PORT_TARGET.vueSfc ? 91_356 : 91_358;
    mount(root, {
      render: () => h(createHost({ ref: receive, style: { marginTop: 12 } })),
    });
    try {
      await nextTick();
      expect(
        fabric.find(node => node.viewName === 'AndroidDrawerLayout'),
      ).toBeUndefined();
      const fallback = fabric.find(
        node => StyleSheet.flatten(node.props.style)?.marginTop === 12,
      );
      expect(StyleSheet.flatten(fallback?.props.style)).toMatchObject({
        alignSelf: 'flex-start',
        borderColor: 'red',
        borderWidth: 1,
        marginTop: 12,
      });
      expect(
        fabric.find(node => node.props.testID === 'content'),
      ).toBeDefined();
      const instance = receive.mock.calls.at(-1)?.[0];
      expect(instance).toBeTruthy();
      for (const name of [
        'openDrawer',
        'closeDrawer',
        'blur',
        'focus',
        'measure',
        'measureInWindow',
        'measureLayout',
        'setNativeProps',
      ]) {
        expect(() =>
          Reflect.apply(Reflect.get(instance, name), instance, []),
        ).toThrow('DrawerLayoutAndroid is only available on Android');
      }
    } finally {
      unmount(root);
      await nextTick();
    }
    expect(receive.mock.calls.at(-1)?.[0]).toBeNull();
  },
  120_000,
);
