// Upstream safe-area-context under the React adapter, the reference of every port, and the
// GENERATED React port of it, which has to pass the very same cases
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, setNativeViewConfigSource, unmount } from '@symbiote-native/react';
import {
  createLiveTree,
  installRecordingFabric,
  payloadOf,
} from '@symbiote-native/test-utils';
import {
  SAFE_AREA_CORNER,
  SAFE_AREA_INITIAL_INSETS,
  SAFE_AREA_LISTENER,
  SAFE_AREA_REF,
  SAFE_AREA_SCREEN,
  cornerLabel,
  viewNameOf,
} from '../fixtures/safe-area-context/scenarios';

// The port is written before the mocks register: a mock of a missing path never matches
const { outDir } = await vi.hoisted(async () => {
  const { fileURLToPath: toPath } = await import('node:url');
  const migrator = await import('./port/port-package');
  const source = toPath(new URL('../node_modules/react-native-safe-area-context/src', import.meta.url));
  const out = toPath(new URL('../.ports/oracle/safe-area-context/react', import.meta.url));
  migrator.portPackage(source, out, migrator.PORT_TARGET.react);
  return { outDir: out };
});

// The package's own CJS `main` hands `react-native` to Node untransformed, so its ESM build is used
const UPSTREAM = 'react-native-safe-area-context/lib/module/index.js';

// A codegen spec needs the TurboModule registry, and a bare view name is what it hands React anyway
vi.mock('react-native-safe-area-context/lib/module/specs/NativeSafeAreaProvider.js', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('react-native-safe-area-context/lib/module/specs/NativeSafeAreaView.js', () => ({
  default: 'RNCSafeAreaView',
}));
vi.mock('../.ports/oracle/safe-area-context/react/specs/NativeSafeAreaProvider', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('../.ports/oracle/safe-area-context/react/specs/NativeSafeAreaView', () => ({
  default: 'RNCSafeAreaView',
}));
// The two modules upstream reads are the ones the React adapter hands an app
vi.mock('react-native', async () => {
  const adapter = await import('@symbiote-native/react');
  return { Dimensions: adapter.Dimensions, StyleSheet: adapter.StyleSheet };
});

type ISafeArea = typeof import('react-native-safe-area-context');

const upstream: ISafeArea = await import(/* @vite-ignore */ UPSTREAM);
const ported: ISafeArea = await import(/* @vite-ignore */ `${outDir}/index.tsx`);
const SOURCES = [
  { label: 'upstream safe-area', source: upstream },
  { label: 'the generated React port', source: ported },
];

const ROOT_TAG = 90_615;
const PROVIDER_VIEW = 'RNCSafeAreaProvider';
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

setNativeViewConfigSource(name =>
  name === PROVIDER_VIEW
    ? { directEventTypes: { topInsetsChange: { registrationName: 'onInsetsChange' } } }
    : undefined,
);

const INSETS = { top: 47, right: 0, bottom: 34, left: 0 };
const FRAME = { x: 0, y: 0, width: 390, height: 844 };
const METRICS = { insets: INSETS, frame: FRAME };

let renders = 0;

function screen(): string {
  return live.serialize(live.appRoot());
}

function viewPayload(viewName: string): Record<string, unknown> {
  const view = fabric.find(each => each.viewName === viewName);
  if (!view) throw new Error(`no ${viewName} was created`);
  return payloadOf(view.handle);
}

function fireInsets(nativeEvent: Record<string, unknown>): void {
  const node = fabric.find(each => each.viewName === PROVIDER_VIEW);
  const target = node?.instanceHandle;
  if (typeof target !== 'object' || target === null) {
    throw new Error(`no ${PROVIDER_VIEW} was created`);
  }
  fabric.fireEvent(target, 'topInsetsChange', nativeEvent);
}

beforeEach(() => {
  fabric.reset();
  renders = 0;
});
afterEach(() => unmount(ROOT_TAG));

describe.each(SOURCES)('$label under the React adapter', ({ source }) => {
  const {
    SafeAreaConsumer,
    SafeAreaListener,
    SafeAreaProvider,
    SafeAreaView,
    useSafeAreaInsets,
    useSafeAreaFrame,
    withSafeAreaInsets,
  } = source;

  function InsetsProbe() {
    const insets = useSafeAreaInsets();
    const frame = useSafeAreaFrame();
    renders += 1;
    return createElement('text', null, `top=${insets.top} w=${frame.width}`);
  }

  function CornerProbe() {
    const plain = useSafeAreaInsets();
    const vertical = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
    const horizontal = useSafeAreaInsets({ cornerAdaptation: 'horizontal' });
    return createElement('text', null, cornerLabel(plain, vertical, horizontal));
  }

  function renderTree(children: ReactNode, initialMetrics = METRICS): void {
    mount(ROOT_TAG, createElement(SafeAreaProvider, { initialMetrics }, children));
  }

  function mountListener(onChange: (data: unknown) => void): void {
    mount(
      ROOT_TAG,
      createElement(
        SafeAreaListener,
        { onChange, pointerEvents: 'none' },
        createElement('text', null, 'listening'),
      ),
    );
  }

  it('hands the initial metrics to a consumer', () => {
    renderTree(createElement(InsetsProbe));

    expect(screen()).toBe(SAFE_AREA_SCREEN.mounted);
  });

  it('repaints the consumer on a native insets event', () => {
    renderTree(createElement(InsetsProbe));

    fireInsets({ insets: { ...INSETS, top: 59 }, frame: { ...FRAME, width: 430 } });

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterInsetsEvent);
  });

  it('keeps the frame when an event carries none', () => {
    renderTree(createElement(InsetsProbe));

    fireInsets({ insets: { ...INSETS, top: 59 } });

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterFramelessEvent);
  });

  it('does not repaint when the same insets and frame arrive again', () => {
    renderTree(createElement(InsetsProbe));
    const afterMount = renders;

    fireInsets({ insets: { ...INSETS }, frame: { ...FRAME } });

    expect(renders).toBe(afterMount);
  });

  it('lets a nested Provider inherit its parent metrics', () => {
    renderTree(createElement(SafeAreaProvider, null, createElement(InsetsProbe)));

    expect(screen()).toBe(SAFE_AREA_SCREEN.nested);
  });

  it('gives each axis its corner insets, and the regular ones to an axis without them', () => {
    renderTree(createElement(CornerProbe), SAFE_AREA_CORNER.metrics);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerMounted);
  });

  it('repaints the corner readers on an event that carries corner insets', () => {
    renderTree(createElement(CornerProbe), SAFE_AREA_CORNER.metrics);

    fireInsets(SAFE_AREA_CORNER.cornerEvent);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterEvent);
  });

  it('moves both axes with the regular insets on an event without corner ones', () => {
    renderTree(createElement(CornerProbe), SAFE_AREA_CORNER.metrics);

    fireInsets(SAFE_AREA_CORNER.plainEvent);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterPlainEvent);
  });

  it('starts every axis from `initialSafeAreaInsets` when it gets no metrics', () => {
    mount(
      ROOT_TAG,
      createElement(
        SafeAreaProvider,
        { initialSafeAreaInsets: SAFE_AREA_INITIAL_INSETS },
        createElement(CornerProbe),
      ),
    );

    expect(screen()).toBe(SAFE_AREA_SCREEN.fromInitialInsets);
  });

  it('paints what SafeAreaListener is given as children, with no Provider above', () => {
    mountListener(() => {});

    expect(screen()).toBe(SAFE_AREA_SCREEN.listener);
  });

  it('hands `onChange` of SafeAreaListener the insets and the frame of each event', () => {
    const received: unknown[] = [];
    mountListener(data => void received.push(data));

    fireInsets(SAFE_AREA_LISTENER.event);

    expect(received).toEqual([SAFE_AREA_LISTENER.change]);
  });

  it('fills the screen with SafeAreaListener and hands its view props on', () => {
    mountListener(() => {});

    expect(viewPayload(PROVIDER_VIEW)).toMatchObject({ flex: 1, pointerEvents: 'none' });
  });

  it('hands the insets to a render-prop Consumer', () => {
    renderTree(
      createElement(SafeAreaConsumer, {
        children: insets => createElement('text', null, `consumer top=${insets?.top}`),
      }),
    );

    expect(screen()).toBe(SAFE_AREA_SCREEN.consumer);
  });

  it('hands the insets to a component wrapped by withSafeAreaInsets, beside its own props', () => {
    const Labelled = ({ insets, label }: { insets: { top: number }; label: string }) =>
      createElement('text', null, `hoc top=${insets.top} label=${label}`);
    const WithInsets = withSafeAreaInsets<{ label: string }>(Labelled);
    renderTree(createElement(WithInsets, { label: 'a' }));

    expect(screen()).toBe(SAFE_AREA_SCREEN.withInsets);
  });

  it('paints what SafeAreaView is given as children inside its native view', () => {
    renderTree(createElement(SafeAreaView, null, createElement('text', null, 'inside')));

    expect(screen()).toBe(SAFE_AREA_SCREEN.viewChildren);
  });

  it("hands a caller's ref the native view of SafeAreaView and of SafeAreaProvider", () => {
    const received: unknown[] = [];
    const ref = (handle: unknown): void => void received.push(handle);
    mount(
      ROOT_TAG,
      createElement(
        SafeAreaProvider,
        { initialMetrics: METRICS, ref },
        createElement(SafeAreaView, { ref }),
      ),
    );

    expect(received.map(viewNameOf).sort()).toEqual([SAFE_AREA_REF.provider, SAFE_AREA_REF.view]);
  });

  it("hands a caller's ref through withSafeAreaInsets to the wrapped component", () => {
    const received: unknown[] = [];
    const Labelled = ({ ref }: { ref?: (handle: unknown) => void }) =>
      createElement('text', { ref }, 'wrapped');
    const WithInsets = withSafeAreaInsets<{ ref?: (handle: unknown) => void }>(Labelled);
    renderTree(createElement(WithInsets, { ref: handle => void received.push(handle) }));

    expect(received.map(viewNameOf)).toEqual([SAFE_AREA_REF.wrapped]);
  });

  it('commits all four edges when SafeAreaView gets an array', () => {
    renderTree(createElement(SafeAreaView, { edges: ['top'] }));

    expect(viewPayload('RNCSafeAreaView')).toMatchObject({
      edges: { top: 'additive', right: 'off', bottom: 'off', left: 'off' },
    });
  });
});
