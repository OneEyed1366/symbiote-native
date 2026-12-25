import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire, Module } from 'node:module';
import { createComponent } from 'solid-js';
import { mount, unmount } from '@symbiote-native/solid';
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
import '../slow-compile.fixture';
import { portPackage } from '../port/port-package';
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Pressability/PressabilityDebug', () => ({
  PressabilityDebugView: () => null,
}));

function stubDrawerHost() {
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
  setReactNativeHost({
    codegenNativeComponent: (name: string) => name,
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
  const require = createRequire(import.meta.url);
  const entry = require.resolve('react-native');
  const previous = require.cache[entry];
  const mod = new Module(entry);
  mod.exports = { DrawerLayoutAndroid: 'AndroidDrawerLayout' };
  mod.loaded = true;
  require.cache[entry] = mod;
  onTestFinished(() => {
    if (previous) require.cache[entry] = previous;
    else delete require.cache[entry];
  });
  const previousOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', {
    value: 'android',
    configurable: true,
  });
  onTestFinished(() => {
    if (previousOS) Object.defineProperty(Platform, 'OS', previousOS);
    vi.unstubAllGlobals();
  });
}

function writeDrawerHost(out: string): string {
  const host = join(out, 'legacy-drawer-test.tsx');
  writeFileSync(
    host,
    `import { LegacyDrawerLayoutAndroid } from './components/GestureComponents';
export function Host(props: {
  onRef: (value: unknown) => void;
  onOpen: () => void;
  onClose: () => void;
  onState: (state: string) => void;
  onSlide: () => void;
}) {
  const navigation = () => <view testID="navigation" />;
  return (
    <LegacyDrawerLayoutAndroid
      drawerWidth={260}
      drawerPosition="left"
      drawerLockMode="unlocked"
      statusBarBackgroundColor="#123456"
      keyboardDismissMode="on-drag"
      renderNavigationView={navigation}
      onDrawerOpen={props.onOpen}
      onDrawerClose={props.onClose}
      onDrawerStateChanged={props.onState}
      onDrawerSlide={props.onSlide}
      ref={props.onRef}
    >
      <view testID="content" />
    </LegacyDrawerLayoutAndroid>
  );
}
`,
  );
  return host;
}

type IFabric = ReturnType<typeof installRecordingFabric>;

function expectDrawerStyles(fabric: IFabric) {
  const drawer = fabric.find(node => node.viewName === 'AndroidDrawerLayout');
  expect(drawer).toBeDefined();
  if (!drawer) throw new Error('Missing native drawer');
  expect(drawer.props).toMatchObject({
    drawerBackgroundColor: 'white',
    drawerWidth: 260,
    drawerPosition: 'left',
    drawerLockMode: 'unlocked',
  });
  expect(drawer.props).not.toHaveProperty('renderNavigationView');
  expect(fabric.find(node => node.props.testID === 'content')).toBeDefined();
  expect(fabric.find(node => node.props.testID === 'navigation')).toBeDefined();
  expect(
    fabric.find(
      node =>
        StyleSheet.flatten(node.props.style)?.backgroundColor === '#123456',
    ),
  ).toBeDefined();
  expect(
    fabric.find(
      node =>
        StyleSheet.flatten(node.props.style)?.backgroundColor ===
        'rgba(0, 0, 0, 0.251)',
    ),
  ).toBeDefined();
  return drawer;
}

function drawerPointerEvents(live: ReturnType<typeof createLiveTree>) {
  return live.findLive(
    live.appRoot(),
    node =>
      node.props.pointerEvents === 'none' ||
      node.props.pointerEvents === 'auto',
  )?.props.pointerEvents;
}

async function startDrawer() {
  const require = createRequire(import.meta.url);
  const upstream = join(
    dirname(require.resolve('react-native-gesture-handler/package.json')),
    'src',
  );
  const out = join(
    process.cwd(),
    'packages/react-migrator/.ports/rules/solid-legacy-drawer-upstream',
  );
  const report = portPackage(upstream, out, PORT_TARGET.solid);
  expect(report.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );

  stubDrawerHost();
  const hostPath = writeDrawerHost(out);
  const { Host } = await import(/* @vite-ignore */ hostPath);
  const state: { ref: unknown } = { ref: undefined };
  const callbacks = {
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onState: vi.fn(),
    onSlide: vi.fn(),
  };
  const dismiss = vi.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  onTestFinished(() => dismiss.mockRestore());
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_613;
  mount(root, () =>
    createComponent(Host, {
      onRef: (value: unknown) => {
        state.ref = value;
      },
      ...callbacks,
    }),
  );
  await vi.waitFor(() => expect(state.ref).toBeDefined());
  return { fabric, live, state, dismiss, root, ...callbacks };
}

it('renders upstream Android drawer, dispatches ref commands and maps drawer events', async () => {
  const scenario = await startDrawer();
  const {
    fabric,
    live,
    state,
    dismiss,
    root,
    onOpen,
    onClose,
    onState,
    onSlide,
  } = scenario;
  try {
    const drawer = expectDrawerStyles(fabric);
    expect(drawerPointerEvents(live)).toBe('none');
    const ref = state.ref;
    if (!ref || typeof ref !== 'object') throw new Error('Missing drawer ref');
    const open = Reflect.get(ref, 'openDrawer');
    const close = Reflect.get(ref, 'closeDrawer');
    expect(typeof open).toBe('function');
    expect(typeof close).toBe('function');
    Reflect.apply(open, ref, []);
    Reflect.apply(close, ref, []);
    const drawerCommands = fabric.commands
      .filter(command => command.handle === drawer.handle)
      .map(command => command.commandName);
    expect(drawerCommands).toEqual(['openDrawer', 'closeDrawer']);

    fabric.fireEvent(drawer.handle, 'topDrawerOpen');
    await vi.waitFor(() => expect(drawerPointerEvents(live)).toBe('auto'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    fabric.fireEvent(drawer.handle, 'topDrawerStateChanged', {
      drawerState: 1,
    });
    expect(onState).toHaveBeenCalledWith('Dragging');
    fabric.fireEvent(drawer.handle, 'topDrawerSlide', { drawerOffset: 0.4 });
    expect(onSlide).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    fabric.fireEvent(drawer.handle, 'topDrawerClose');
    await vi.waitFor(() => expect(drawerPointerEvents(live)).toBe('none'));
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount(root);
    await vi.waitFor(() => expect(state.ref).toBeNull());
  } finally {
    unmount(root);
  }
}, 60_000);
