import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire, Module } from 'node:module';
import { compile } from 'svelte/compiler';
import { flushSync } from 'svelte';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  Keyboard,
  Platform,
  setNativeViewConfigSource,
  setReactNativeHost,
  StyleSheet,
} from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it, onTestFinished, vi } from 'vitest';
import { portPackage } from '../port/port-package';
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

// Keep tag allocation apart so the drawer scenario stays readable
function assignTags(fabric: ReturnType<typeof installRecordingFabric>) {
  const committedRecordOf = fabric.committedRecordOf;
  let nextTag = 100;
  const tags = new WeakMap<object, number>();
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
}

// Keep fixture compilation apart from its runtime assertions
function createHost(out: string): string {
  const host = join(out, 'legacy-drawer-test.mjs');
  const source = `<script>
    import Root from './components/GestureHandlerRootView.svelte';
    import { LegacyDrawerLayoutAndroid as Drawer } from './components/GestureComponents';
    import { drawData } from './ported-component';
    let { receive, onOpen, onClose, onState, onSlide } = $props();
    const navigation = () => drawData({ type: 'view', props: { testID: 'navigation' } });
  </script><Root><Drawer drawerWidth={260} drawerPosition="left" drawerLockMode="unlocked" statusBarBackgroundColor="#123456" keyboardDismissMode="on-drag" renderNavigationView={navigation} onDrawerOpen={onOpen} onDrawerClose={onClose} onDrawerStateChanged={onState} onDrawerSlide={onSlide} ref={receive}><view testID="content" /></Drawer></Root>`;
  writeFileSync(
    host,
    compile(source, {
      filename: 'legacy-drawer-test.svelte',
      generate: 'client',
    }).js.code,
  );
  return host;
}

function stubReactNative() {
  const require = createRequire(import.meta.url);
  const entry = require.resolve('react-native');
  const previous = require.cache[entry];
  const module = new Module(entry);
  module.exports = { DrawerLayoutAndroid: 'AndroidDrawerLayout' };
  module.loaded = true;
  require.cache[entry] = module;
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', {
    value: 'android',
    configurable: true,
  });
  return () => {
    if (previous) require.cache[entry] = previous;
    else delete require.cache[entry];
    if (platform) Object.defineProperty(Platform, 'OS', platform);
  };
}

function stubDrawerHost() {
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
    NativeModules: { PlatformConstants: { forceTouchAvailable: false } },
    DeviceEventEmitter: {
      addListener: () => ({ remove() {} }),
      emit() {},
      removeAllListeners() {},
    },
  });
  onTestFinished(stubReactNative());
}

const microtask = (): Promise<void> =>
  new Promise(resolve => queueMicrotask(resolve));

async function drainLifecycle(): Promise<void> {
  // Each pass runs the effects the previous microtask queued, so order is the dependency
  await microtask();
  flushSync();
  await microtask();
  flushSync();
  await microtask();
  flushSync();
}

type IDrawerFabric = ReturnType<typeof installRecordingFabric>;

function drawerSubviewEvents(live: ReturnType<typeof createLiveTree>): unknown {
  return live.findLive(
    live.appRoot(),
    node =>
      node.props.pointerEvents === 'none' ||
      node.props.pointerEvents === 'auto',
  )?.props.pointerEvents;
}

function expectDrawerStylesAndProps(fabric: IDrawerFabric) {
  const drawer = fabric.find(node => node.viewName === 'AndroidDrawerLayout');
  expect(drawer).toBeDefined();
  if (!drawer) return;
  expect(drawer.props).toMatchObject({
    drawerBackgroundColor: 'white',
    drawerWidth: 260,
    drawerPosition: 'left',
    drawerLockMode: 'unlocked',
  });
  expect(drawer.props).not.toHaveProperty('renderNavigationView');
  const spacer = fabric.find(
    node => StyleSheet.flatten(node.props.style)?.backgroundColor === '#123456',
  );
  const overlay = fabric.find(
    node =>
      StyleSheet.flatten(node.props.style)?.backgroundColor ===
      'rgba(0, 0, 0, 0.251)',
  );
  expect(spacer).toBeDefined();
  expect(overlay).toBeDefined();
  return drawer;
}

async function startDrawerScenario() {
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/legacy-drawer-upstream',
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
  const host = createHost(out);
  stubDrawerHost();
  const { default: Host } = await import(/* @vite-ignore */ host);
  const fabric = installRecordingFabric();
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
  assignTags(fabric);
  const state: { ref: unknown } = { ref: undefined };
  const onOpen = vi.fn();
  const onClose = vi.fn();
  const onState = vi.fn();
  const onSlide = vi.fn();
  const dismiss = vi.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  onTestFinished(() => dismiss.mockRestore());
  onTestFinished(stubReactNative());
  const root = 91_337;
  mount(root, Host, {
    receive: (value: unknown) => {
      state.ref = value;
    },
    onOpen,
    onClose,
    onState,
    onSlide,
  });
  await drainLifecycle();
  const nativeDrawer = expectDrawerStylesAndProps(fabric);
  if (!nativeDrawer) throw new Error('Missing native drawer');
  const live = createLiveTree(fabric);
  return {
    fabric,
    live,
    nativeDrawer,
    state,
    onOpen,
    onClose,
    onState,
    onSlide,
    dismiss,
    fire: (event: string, payload?: object) => {
      fabric.fireEvent(nativeDrawer.handle, event, payload);
      flushSync();
    },
    stop: () => {
      unmount(root);
      flushSync();
      vi.unstubAllGlobals();
    },
  };
}

it('renders drawer navigation and content and dispatches commands from its ref', async () => {
  const scenario = await startDrawerScenario();
  try {
    const { fabric, nativeDrawer, state, live } = scenario;
    expect(fabric.find(node => node.props.testID === 'content')).toBeDefined();
    expect(
      fabric.find(node => node.props.testID === 'navigation'),
    ).toBeDefined();
    const drawerRef = state.ref;
    expect(drawerRef).toHaveProperty('openDrawer');
    expect(drawerRef).toHaveProperty('closeDrawer');
    for (const method of [
      'blur',
      'focus',
      'measure',
      'measureInWindow',
      'measureLayout',
      'setNativeProps',
    ]) {
      expect(drawerRef).toHaveProperty(method, expect.any(Function));
    }
    if (!drawerRef || typeof drawerRef !== 'object')
      throw new Error('Missing drawer ref');
    const open = Reflect.get(drawerRef, 'openDrawer');
    const close = Reflect.get(drawerRef, 'closeDrawer');
    if (typeof open !== 'function' || typeof close !== 'function')
      throw new Error('Missing drawer commands');
    open.call(drawerRef);
    close.call(drawerRef);
    const handle = nativeDrawer.handle;
    expect(
      fabric.commands
        .filter(command => command.handle === handle)
        .map(command => command.commandName),
    ).toEqual(['openDrawer', 'closeDrawer']);
    expect(drawerSubviewEvents(live)).toBe('none');
    scenario.fire('topDrawerOpen');
    expect(scenario.onOpen).toHaveBeenCalledOnce();
    expect(drawerSubviewEvents(live)).toBe('auto');
    scenario.fire('topDrawerStateChanged', { drawerState: 1 });
    expect(scenario.onState).toHaveBeenCalledWith('Dragging');
    scenario.fire('topDrawerSlide', { drawerOffset: 0.4 });
    expect(scenario.onSlide).toHaveBeenCalledOnce();
    expect(scenario.dismiss).toHaveBeenCalledOnce();
    scenario.fire('topDrawerClose');
    expect(drawerSubviewEvents(live)).toBe('none');
    expect(scenario.onClose).toHaveBeenCalledOnce();
    scenario.stop();
    expect(state.ref).toBeNull();
  } finally {
    scenario.stop();
  }
}, 60_000);
