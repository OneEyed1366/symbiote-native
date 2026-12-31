// The GENERATED Vue ports of upstream safe-area, SFC and TSX, diffed with the upstream React tree
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component, ComputedRef, VNode } from '@vue/runtime-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, setNativeViewConfigSource, unmount } from '@symbiote-native/vue';
import { createLiveTree, installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import {
  SAFE_AREA_CORNER,
  SAFE_AREA_INITIAL_INSETS,
  SAFE_AREA_LISTENER,
  SAFE_AREA_REF,
  SAFE_AREA_SCREEN,
  cornerLabel,
  viewNameOf,
} from '../fixtures/safe-area-context/scenarios';

// The ports are written before the mocks register: a mock of a missing path never matches
const { ports: portDirs } = await vi.hoisted(async () => {
  const { fileURLToPath: toPath } = await import('node:url');
  const migrator = await import('./port/port-package');
  const upstream = toPath(new URL('../node_modules/react-native-safe-area-context/src', import.meta.url));
  const oracle = toPath(new URL('../.ports/oracle/safe-area-context', import.meta.url));
  const targets = [migrator.PORT_TARGET.vueSfc, migrator.PORT_TARGET.vueTsx] as const;
  for (const target of targets) migrator.portPackage(upstream, `${oracle}/${target}`, target);
  return { ports: targets.map(target => ({ target, outDir: `${oracle}/${target}` })) };
});

// A codegen spec needs the TurboModule registry, and a bare view name is what it hands Vue anyway
vi.mock('../.ports/oracle/safe-area-context/vue-sfc/specs/NativeSafeAreaProvider', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('../.ports/oracle/safe-area-context/vue-sfc/specs/NativeSafeAreaView', () => ({
  default: 'RNCSafeAreaView',
}));
vi.mock('../.ports/oracle/safe-area-context/vue-tsx/specs/NativeSafeAreaProvider', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('../.ports/oracle/safe-area-context/vue-tsx/specs/NativeSafeAreaView', () => ({
  default: 'RNCSafeAreaView',
}));

type IInsets = { top: number };
type IFrame = { width: number };
type IPortedSafeArea = {
  SafeAreaProvider: Component;
  SafeAreaListener: Component;
  SafeAreaView: Component;
  SafeAreaConsumer: Component;
  withSafeAreaInsets: (wrapped: Component) => Component;
  useSafeAreaInsets: (options?: {
    cornerAdaptation: 'vertical' | 'horizontal';
  }) => ComputedRef<IInsets & { right: number }>;
  useSafeAreaFrame: () => ComputedRef<IFrame>;
};

const ports = await Promise.all(
  portDirs.map(async ({ target, outDir }) => {
    const port: IPortedSafeArea = await import(/* @vite-ignore */ `${outDir}/index.ts`);
    return { target, port };
  }),
);

const ROOT_TAG = 90_617;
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

function fireInsets(nativeEvent: Record<string, unknown>): void {
  const target = fabric.find(each => each.viewName === PROVIDER_VIEW)?.instanceHandle;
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

describe.each(ports)('the generated $target safe-area port against the upstream React tree', ({ port }) => {
  const InsetsProbe = defineComponent(() => {
    const insets = port.useSafeAreaInsets();
    const frame = port.useSafeAreaFrame();
    return (): VNode => {
      renders += 1;
      return h('text', null, `top=${insets.value.top} w=${frame.value.width}`);
    };
  });
  const probe = (): VNode => h(InsetsProbe);

  // The surface commits after Vue's flush, so a test reads the tree a tick after mounting it
  async function renderTree(child: () => VNode, initialMetrics = METRICS): Promise<void> {
    mount(ROOT_TAG, {
      render: (): VNode => h(port.SafeAreaProvider, { initialMetrics }, { default: child }),
    });
    await nextTick();
  }

  it('paints what upstream paints on mount', async () => {
    await renderTree(probe);

    expect(screen()).toBe(SAFE_AREA_SCREEN.mounted);
  });

  it('paints what upstream paints after a native insets event', async () => {
    await renderTree(probe);

    fireInsets({ insets: { ...INSETS, top: 59 }, frame: { ...FRAME, width: 430 } });
    await nextTick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterInsetsEvent);
  });

  it('keeps the frame when an event carries none, as upstream', async () => {
    await renderTree(probe);

    fireInsets({ insets: { ...INSETS, top: 59 } });
    await nextTick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterFramelessEvent);
  });

  it('lets a nested Provider inherit its parent metrics, as upstream', async () => {
    await renderTree(() => h(port.SafeAreaProvider, null, { default: probe }));

    expect(screen()).toBe(SAFE_AREA_SCREEN.nested);
  });

  const CornerProbe = defineComponent(() => {
    const plain = port.useSafeAreaInsets();
    const vertical = port.useSafeAreaInsets({ cornerAdaptation: 'vertical' });
    const horizontal = port.useSafeAreaInsets({ cornerAdaptation: 'horizontal' });
    return (): VNode => h('text', null, cornerLabel(plain.value, vertical.value, horizontal.value));
  });

  const renderCorner = (): Promise<void> =>
    renderTree(() => h(CornerProbe), SAFE_AREA_CORNER.metrics);

  it('gives each axis its corner insets, and the regular ones to an axis without them', async () => {
    await renderCorner();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerMounted);
  });

  it('repaints the corner readers on an event that carries corner insets', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.cornerEvent);
    await nextTick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterEvent);
  });

  it('moves both axes with the regular insets on an event without corner ones', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.plainEvent);
    await nextTick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterPlainEvent);
  });

  it('starts every axis from `initialSafeAreaInsets` with no metrics, as upstream', async () => {
    mount(ROOT_TAG, {
      render: (): VNode =>
        h(
          port.SafeAreaProvider,
          { initialSafeAreaInsets: SAFE_AREA_INITIAL_INSETS },
          { default: () => h(CornerProbe) },
        ),
    });
    await nextTick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.fromInitialInsets);
  });

  async function mountListener(onChange: (data: unknown) => void): Promise<void> {
    mount(ROOT_TAG, {
      render: (): VNode =>
        h(
          port.SafeAreaListener,
          { onChange, pointerEvents: 'none' },
          { default: () => h('text', null, 'listening') },
        ),
    });
    await nextTick();
  }

  it('paints what SafeAreaListener is given as children, with no Provider above', async () => {
    await mountListener(() => {});

    expect(screen()).toBe(SAFE_AREA_SCREEN.listener);
  });

  it('hands `onChange` of SafeAreaListener the insets and the frame of each event', async () => {
    const received: unknown[] = [];
    await mountListener(data => void received.push(data));

    fireInsets(SAFE_AREA_LISTENER.event);

    expect(received).toEqual([SAFE_AREA_LISTENER.change]);
  });

  it('fills the screen with SafeAreaListener and hands its view props on', async () => {
    await mountListener(() => {});

    const view = fabric.find(each => each.viewName === PROVIDER_VIEW);

    expect(view && payloadOf(view.handle)).toMatchObject({ flex: 1, pointerEvents: 'none' });
  });

  it('hands the insets to a Consumer through its default slot, as upstream', async () => {
    await renderTree(() =>
      h(port.SafeAreaConsumer, null, {
        default: (insets: IInsets | null) => h('text', null, `consumer top=${insets?.top}`),
      }),
    );

    expect(screen()).toBe(SAFE_AREA_SCREEN.consumer);
  });

  it('hands the insets to a component wrapped by withSafeAreaInsets, beside its own props', async () => {
    const Labelled = defineComponent({
      props: { insets: { type: Object, required: true }, label: { type: String, required: true } },
      setup: props => (): VNode => h('text', null, `hoc top=${props.insets.top} label=${props.label}`),
    });
    const WithInsets = port.withSafeAreaInsets(Labelled);
    await renderTree(() => h(WithInsets, { label: 'a' }));

    expect(screen()).toBe(SAFE_AREA_SCREEN.withInsets);
  });

  it('paints what SafeAreaView is given as children inside its native view, as upstream', async () => {
    await renderTree(() => h(port.SafeAreaView, null, { default: () => h('text', null, 'inside') }));

    expect(screen()).toBe(SAFE_AREA_SCREEN.viewChildren);
  });

  // A Vue ref on a component is its instance, whose `$el` is the node its root rendered
  const rootOf = (instance: unknown): unknown =>
    typeof instance === 'object' && instance !== null && '$el' in instance ? instance.$el : instance;

  it("gives a caller's ref the native view as `$el`, where upstream hands the view itself", async () => {
    const received: unknown[] = [];
    const ref = (instance: unknown): void => void received.push(rootOf(instance));
    mount(ROOT_TAG, {
      render: (): VNode =>
        h(
          port.SafeAreaProvider,
          { initialMetrics: METRICS, ref },
          { default: () => h(port.SafeAreaView, { ref }) },
        ),
    });
    await nextTick();

    expect(received.map(viewNameOf).sort()).toEqual([SAFE_AREA_REF.provider, SAFE_AREA_REF.view]);
  });

  it("reaches the wrapped component's root through a ref on a withSafeAreaInsets result", async () => {
    const received: unknown[] = [];
    const WithInsets = port.withSafeAreaInsets(
      defineComponent(() => (): VNode => h('text', null, 'wrapped')),
    );
    await renderTree(() =>
      h(WithInsets, { ref: (instance: unknown) => void received.push(rootOf(instance)) }),
    );

    expect(received.map(viewNameOf)).toEqual([SAFE_AREA_REF.wrapped]);
  });

  it('commits all four edges when SafeAreaView gets an array, as upstream', async () => {
    await renderTree(() => h(port.SafeAreaView, { edges: ['top'] }));

    const view = fabric.find(each => each.viewName === 'RNCSafeAreaView');
    if (!view) throw new Error('no RNCSafeAreaView was created');
    expect(payloadOf(view.handle)).toMatchObject({
      edges: { top: 'additive', right: 'off', bottom: 'off', left: 'off' },
    });
  });

  it('does not repaint when the same insets and frame arrive again, as upstream', async () => {
    await renderTree(probe);
    const afterMount = renders;

    fireInsets({ insets: { ...INSETS }, frame: { ...FRAME } });
    await nextTick();

    expect(renders).toBe(afterMount);
  });
});
