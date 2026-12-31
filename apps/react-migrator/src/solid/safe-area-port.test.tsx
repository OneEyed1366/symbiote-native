/** @jsxImportSource @symbiote-native/solid */
// The GENERATED Solid port of upstream safe-area, diffed with the upstream React tree
import type { Accessor } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, setNativeViewConfigSource, unmount } from '@symbiote-native/solid';
import { createLiveTree, installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import {
  SAFE_AREA_CORNER,
  SAFE_AREA_INITIAL_INSETS,
  SAFE_AREA_LISTENER,
  SAFE_AREA_REF,
  SAFE_AREA_SCREEN,
  cornerLabel,
  viewNameOf,
} from '../../fixtures/safe-area-context/scenarios';

// The port is written before the mocks register: a mock of a missing path never matches
const { outDir } = await vi.hoisted(async () => {
  const { fileURLToPath: toPath } = await import('node:url');
  const migrator = await import('../port/port-package');
  const upstream = toPath(new URL('../../node_modules/react-native-safe-area-context/src', import.meta.url));
  const out = toPath(new URL('../../.ports/oracle/safe-area-context/solid', import.meta.url));
  migrator.portPackage(upstream, out, migrator.PORT_TARGET.solid);
  return { outDir: out };
});

// A codegen spec needs the TurboModule registry, which a headless run does not have
vi.mock('../../.ports/oracle/safe-area-context/solid/specs/NativeSafeAreaProvider', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('../../.ports/oracle/safe-area-context/solid/specs/NativeSafeAreaView', () => ({
  default: 'RNCSafeAreaView',
}));

type IInsets = { top: number };
type IFrame = { width: number };
type IMetrics = { insets: IInsets; frame: IFrame };
// solid-js's `Component` returns its DOM `JSX.Element`; the adapter's has none
type IComponent<TProps> = (props: TProps) => JSX.Element;
type IRef = (handle: unknown) => void;
type IPortedSafeArea = {
  SafeAreaProvider: IComponent<{
    initialMetrics?: IMetrics;
    initialSafeAreaInsets?: IInsets;
    ref?: IRef;
    children?: JSX.Element;
  }>;
  SafeAreaListener: IComponent<{
    onChange: (data: unknown) => void;
    pointerEvents?: 'none';
    children?: JSX.Element;
  }>;
  SafeAreaView: IComponent<{ edges?: string[]; ref?: IRef; children?: JSX.Element }>;
  SafeAreaConsumer: IComponent<{ children: (insets: IInsets | null) => JSX.Element }>;
  withSafeAreaInsets: <P>(wrapped: IComponent<P & { insets: IInsets }>) => IComponent<P>;
  useSafeAreaInsets: (options?: {
    cornerAdaptation: 'vertical' | 'horizontal';
  }) => Accessor<IInsets & { right: number }>;
  useSafeAreaFrame: () => Accessor<IFrame>;
};

const port: IPortedSafeArea = await import(/* @vite-ignore */ `${outDir}/index.ts`);

const ROOT_TAG = 90_618;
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

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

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

function InsetsProbe(): JSX.Element {
  const insets = port.useSafeAreaInsets();
  const frame = port.useSafeAreaFrame();
  const label = (): string => {
    renders += 1;
    return `top=${insets().top} w=${frame().width}`;
  };
  return <text>{label()}</text>;
}

function CornerProbe(): JSX.Element {
  const plain = port.useSafeAreaInsets();
  const vertical = port.useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const horizontal = port.useSafeAreaInsets({ cornerAdaptation: 'horizontal' });
  return <text>{cornerLabel(plain(), vertical(), horizontal())}</text>;
}

async function renderTree(child: () => JSX.Element, initialMetrics: IMetrics = METRICS): Promise<void> {
  const { SafeAreaProvider } = port;
  mount(ROOT_TAG, () => <SafeAreaProvider initialMetrics={initialMetrics}>{child()}</SafeAreaProvider>);
  await tick();
}

beforeEach(() => {
  fabric.reset();
  renders = 0;
});
afterEach(() => unmount(ROOT_TAG));

describe('the generated Solid safe-area port against the upstream React tree', () => {
  it('paints what upstream paints on mount', async () => {
    await renderTree(() => <InsetsProbe />);

    expect(screen()).toBe(SAFE_AREA_SCREEN.mounted);
  });

  it('paints what upstream paints after a native insets event', async () => {
    await renderTree(() => <InsetsProbe />);

    fireInsets({ insets: { ...INSETS, top: 59 }, frame: { ...FRAME, width: 430 } });
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterInsetsEvent);
  });

  it('keeps the frame when an event carries none, as upstream', async () => {
    await renderTree(() => <InsetsProbe />);

    fireInsets({ insets: { ...INSETS, top: 59 } });
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterFramelessEvent);
  });

  it('lets a nested Provider inherit its parent metrics, as upstream', async () => {
    const { SafeAreaProvider } = port;
    await renderTree(() => (
      <SafeAreaProvider>
        <InsetsProbe />
      </SafeAreaProvider>
    ));

    expect(screen()).toBe(SAFE_AREA_SCREEN.nested);
  });

  const renderCorner = (): Promise<void> =>
    renderTree(() => <CornerProbe />, SAFE_AREA_CORNER.metrics);

  it('gives each axis its corner insets, and the regular ones to an axis without them', async () => {
    await renderCorner();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerMounted);
  });

  it('repaints the corner readers on an event that carries corner insets', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.cornerEvent);
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterEvent);
  });

  it('moves both axes with the regular insets on an event without corner ones', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.plainEvent);
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterPlainEvent);
  });

  it('starts every axis from `initialSafeAreaInsets` with no metrics, as upstream', async () => {
    const { SafeAreaProvider } = port;
    mount(ROOT_TAG, () => (
      <SafeAreaProvider initialSafeAreaInsets={SAFE_AREA_INITIAL_INSETS}>
        <CornerProbe />
      </SafeAreaProvider>
    ));
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.fromInitialInsets);
  });

  async function mountListener(onChange: (data: unknown) => void): Promise<void> {
    const { SafeAreaListener } = port;
    mount(ROOT_TAG, () => (
      <SafeAreaListener onChange={onChange} pointerEvents="none">
        <text>listening</text>
      </SafeAreaListener>
    ));
    await tick();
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

  it('hands the insets to a Consumer through its child function, as upstream', async () => {
    const { SafeAreaConsumer } = port;
    await renderTree(() => (
      <SafeAreaConsumer>{insets => <text>{`consumer top=${insets?.top}`}</text>}</SafeAreaConsumer>
    ));

    expect(screen()).toBe(SAFE_AREA_SCREEN.consumer);
  });

  it('hands the insets to a component wrapped by withSafeAreaInsets, beside its own props', async () => {
    const Labelled = (props: { insets: IInsets; label: string }): JSX.Element => (
      <text>{`hoc top=${props.insets.top} label=${props.label}`}</text>
    );
    const WithInsets = port.withSafeAreaInsets<{ label: string }>(Labelled);
    await renderTree(() => <WithInsets label="a" />);

    expect(screen()).toBe(SAFE_AREA_SCREEN.withInsets);
  });

  it('paints what SafeAreaView is given as children inside its native view, as upstream', async () => {
    const { SafeAreaView } = port;
    await renderTree(() => (
      <SafeAreaView>
        <text>inside</text>
      </SafeAreaView>
    ));

    expect(screen()).toBe(SAFE_AREA_SCREEN.viewChildren);
  });

  it("hands a caller's ref the native view of SafeAreaView and of SafeAreaProvider", async () => {
    const { SafeAreaProvider, SafeAreaView } = port;
    const received: unknown[] = [];
    const ref: IRef = handle => void received.push(handle);
    mount(ROOT_TAG, () => (
      <SafeAreaProvider initialMetrics={METRICS} ref={ref}>
        <SafeAreaView ref={ref} />
      </SafeAreaProvider>
    ));
    await tick();

    expect(received.map(viewNameOf).sort()).toEqual([SAFE_AREA_REF.provider, SAFE_AREA_REF.view]);
  });

  it("hands a caller's ref through withSafeAreaInsets to the wrapped component", async () => {
    const received: unknown[] = [];
    const WithInsets = port.withSafeAreaInsets<{ ref?: IRef }>(props => (
      <text ref={props.ref}>wrapped</text>
    ));
    await renderTree(() => <WithInsets ref={handle => void received.push(handle)} />);

    expect(received.map(viewNameOf)).toEqual([SAFE_AREA_REF.wrapped]);
  });

  it('commits all four edges when SafeAreaView gets an array, as upstream', async () => {
    const { SafeAreaView } = port;
    await renderTree(() => <SafeAreaView edges={['top']} />);

    const view = fabric.find(each => each.viewName === 'RNCSafeAreaView');
    if (!view) throw new Error('no RNCSafeAreaView was created');
    expect(payloadOf(view.handle)).toMatchObject({
      edges: { top: 'additive', right: 'off', bottom: 'off', left: 'off' },
    });
  });

  it('does not repaint when the same insets and frame arrive again, as upstream', async () => {
    await renderTree(() => <InsetsProbe />);
    const afterMount = renders;

    fireInsets({ insets: { ...INSETS }, frame: { ...FRAME } });
    await tick();

    expect(renders).toBe(afterMount);
  });
});
